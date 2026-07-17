import { useEffect, useMemo, useState } from 'react';
import {
  Crown, Network, ShieldCheck, Shield, ShieldAlert, Loader2,
  MapPin, Briefcase, CalendarDays, Activity, ScrollText,
} from 'lucide-react';
import { formatCnpj } from '../lib/format.js';
import { calcularConfiancas } from '../lib/confianca.js';
import { enriquecerGrupo } from '../api.js';
import Kpis from './Kpis.jsx';
import AiAnalysis from './AiAnalysis.jsx';
import CompanyGrid from './CompanyGrid.jsx';
import NetworkTable from './NetworkTable.jsx';
import { useToast } from './Toast.jsx';

const CONF = {
  alta: { ic: ShieldCheck, lbl: 'Confiança alta' },
  media: { ic: Shield, lbl: 'Confiança média' },
  baixa: { ic: ShieldAlert, lbl: 'Confiança baixa' },
};

/**
 * Tela de resultado. Recebe `dados` JÁ depurados (falsos positivos removidos no
 * App) e `aval` = resolução da IA (nome do grupo + confiança), também pronta.
 */
export default function ResultView({ dados, view = 'grupo', aval }) {
  const { grupo, empresas = [], rede = [] } = dados;
  const toast = useToast();
  const [enr, setEnr] = useState({});          // enriquecimento cadastral (cnpj → campos)
  const [enriquecendo, setEnriquecendo] = useState(false);

  const fmtData = (s) => {
    if (!s) return null;
    const [y, m, d] = String(s).slice(0, 10).split('-');
    return d && m && y ? `${d}/${m}/${y}` : s;
  };

  const grupoId = dados.grupoId ?? grupo?.grupo_id ?? grupo?.id;
  const ordenadas = [...empresas].sort((a, b) => (b.score_mae ?? 0) - (a.score_mae ?? 0));
  const mae = ordenadas.find((e) => e.is_cnpj_mae) ?? ordenadas[0];
  const confiancas = useMemo(() => calcularConfiancas(empresas, rede), [empresas, rede]);
  // Empresa PESQUISADA (o CNPJ que o usuário digitou) — é o nome em destaque.
  const origemDoc = String(grupo?.documento_origem || '').replace(/\D/g, '');
  const maeDoc = String(grupo?.cnpj_mae || '').replace(/\D/g, '');
  const pesquisada = empresas.find((e) => e.cnpj === origemDoc) || mae;
  const pesquisadaEnr = { ...pesquisada, ...(enr[origemDoc] || {}) };
  // Empresas com os dados cadastrais mesclados (para a grade de Empresas).
  const empresasMescladas = useMemo(
    () => empresas.map((e) => ({ ...e, ...(enr[e.cnpj] || {}) })),
    [empresas, enr]
  );

  // Enriquecimento cadastral (API): empresa consultada primeiro, holding depois.
  useEffect(() => {
    let vivo = true;
    if (!grupoId) return undefined;
    setEnr({});
    const alvos = [origemDoc, maeDoc].filter((c, i, a) => c && c.length === 14 && a.indexOf(c) === i);
    if (!alvos.length) return undefined;
    (async () => {
      setEnriquecendo(true);
      try {
        for (const c of alvos) {
          const m = await enriquecerGrupo(grupoId, [c]);
          if (!vivo) return;
          if (m && Object.keys(m).length) setEnr((prev) => ({ ...prev, ...m }));
        }
      } finally {
        if (vivo) setEnriquecendo(false);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  // Faixa do GRUPO (acima do nome da empresa pesquisada) — já resolvida pela IA.
  const temNome = aval?.situacao === 'consolidado' && aval.nome;
  const c = CONF[aval?.confianca] || CONF.media;
  const ConfIc = c.ic;

  return (
    <div className="result-fade">
      {/* VISÃO 1 — Grupo (hero + KPIs + Análise por IA) */}
      <div style={{ display: view === 'grupo' ? 'block' : 'none' }}>
      <div className="group-hero anim-up">
        {/* GRUPO (acima) */}
        <div className="hero-group">
          <span className="eyebrow"><Network size={13} /> Grupo econômico</span>
          {temNome ? (
            <span className="hero-grp-name">
              {aval.nome}
              <span className={`conf-badge ${aval.confianca}`}><ConfIc size={12} /> {c.lbl}</span>
              <span className="hero-grp-note">verificado na web</span>
            </span>
          ) : (
            <span className="hero-grp-name muted">Não identificado publicamente · exibindo a holding</span>
          )}
        </div>

        {/* EMPRESA PESQUISADA (destaque) */}
        <h1>{pesquisada?.razao_social || 'Resultado'}</h1>
        <div className="hero-sub">CNPJ consultado · {formatCnpj(origemDoc)}</div>

        {/* DADOS CADASTRAIS (enriquecidos via API) */}
        {(enr[origemDoc] || enriquecendo) && (
          <div className="cadastro">
            {enr[origemDoc] ? (
              <>
                {pesquisadaEnr.situacao_cadastral && (
                  <span className={`cad-chip ${/ativa/i.test(pesquisadaEnr.situacao_cadastral) ? 'ok' : 'warn'}`}>
                    <Activity size={13} /> {pesquisadaEnr.situacao_cadastral}
                  </span>
                )}
                {pesquisadaEnr.cnae_descricao && (
                  <span className="cad-chip"><Briefcase size={13} /> {pesquisadaEnr.cnae_descricao}</span>
                )}
                {(pesquisadaEnr.municipio || pesquisadaEnr.uf) && (
                  <span className="cad-chip"><MapPin size={13} /> {[pesquisadaEnr.municipio, pesquisadaEnr.uf].filter(Boolean).join(' / ')}</span>
                )}
                {pesquisadaEnr.data_abertura && (
                  <span className="cad-chip"><CalendarDays size={13} /> desde {fmtData(pesquisadaEnr.data_abertura)}</span>
                )}
                {pesquisadaEnr.natureza_juridica && (
                  <span className="cad-chip"><ScrollText size={13} /> {pesquisadaEnr.natureza_juridica}</span>
                )}
              </>
            ) : (
              <span className="cad-loading"><Loader2 size={13} className="spin-ic" /> Buscando dados cadastrais<span className="dots" /></span>
            )}
          </div>
        )}

        {/* HOLDING (abaixo) */}
        <div className="holding">
          <div className="h-ic"><Crown size={20} /></div>
          <div>
            <div className="h-name">{mae?.razao_social}</div>
            <div className="h-cnpj">Holding controladora · {formatCnpj(grupo?.cnpj_mae)}</div>
          </div>
        </div>
      </div>

      <Kpis grupo={grupo} empresas={empresas} rede={rede} />

      <AiAnalysis grupoId={grupoId} dados={dados} onDone={() => toast('Análise da IA concluída', 'ok')} />
      </div>

      {/* VISÃO 2 — Empresas (unificadas: direto / indireto / fontes públicas) */}
      <div style={{ display: view === 'empresas' ? 'block' : 'none' }}>
        <CompanyGrid
          empresas={empresasMescladas}
          rede={rede}
          origemDoc={origemDoc}
          confiancas={confiancas}
          conhecidas={temNome && aval?.empresas_conhecidas ? aval.empresas_conhecidas : []}
        />
      </div>

      {/* VISÃO 3 — Rede societária */}
      <div style={{ display: view === 'rede' ? 'block' : 'none' }}>
        <NetworkTable rede={rede} />
      </div>
    </div>
  );
}
