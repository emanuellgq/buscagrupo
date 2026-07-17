import { useState } from 'react';
import {
  Landmark, Search, ArrowRight, Building2, Coins, ScrollText, Info,
  Loader2, Users, FileSearch, Sparkles, ShieldAlert, AlertTriangle, ShieldCheck,
  Home, Trees, Banknote, Layers, Lock, CheckCircle2, ListChecks, Scale, ChevronRight,
} from 'lucide-react';
import { mascararDoc, formatCnpj, brl, brlCompacto, brlExato } from '../lib/format.js';
import { buscarGrupo, analisePatrimonialIA } from '../api.js';
import { classificarBem, tiposDeBem, CATEGORIAS } from '../lib/patrimonio.js';
import { getCache, setCache } from '../lib/resultCache.js';

const soDigitos = (v) => String(v || '').replace(/\D/g, '');

// Ícone por categoria de bem.
const CAT_IC = { imovel: Home, rural: Trees, financeira: Banknote, holding: Layers, operacional: Building2 };
// Ícone + rótulo por tipo de sinal de atenção.
const SINAL = {
  blindagem: { ic: Lock, lbl: 'Blindagem' },
  inadimplencia: { ic: AlertTriangle, lbl: 'Inadimplência' },
  risco: { ic: ShieldAlert, lbl: 'Risco' },
  info: { ic: Info, lbl: 'Informação' },
};
const CONF_LBL = { alta: 'Confiança alta', media: 'Confiança média', baixa: 'Confiança baixa' };

/**
 * Pesquisa Patrimonial — foco no ALVO (o que possui + risco), não no grupo.
 * Fase pública (grátis): participações, base patrimonial estimada, classificação
 * dos bens e análise por IA (perfil, sinais de blindagem/inadimplência via web).
 */
export default function PatrimonialView({ onPesquisar }) {
  const [doc, setDoc] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [rel, setRel] = useState(null);
  // Análise patrimonial por IA (sob demanda).
  const [analise, setAnalise] = useState(null);
  const [analisando, setAnalisando] = useState(false);
  const [erroIA, setErroIA] = useState(null);

  async function investigar(e) {
    e.preventDefault();
    const d = soDigitos(doc);
    if (d.length !== 14) { setErro('Informe um CNPJ válido (14 dígitos).'); return; }
    setErro(null); setCarregando(true); setRel(null); setAnalise(null); setErroIA(null);
    try {
      const dados = await buscarGrupo(d);
      const empresas = dados.empresas || [];
      const rede = dados.rede || [];
      const origem = soDigitos(dados.grupo?.documento_origem);
      const alvo = empresas.find((x) => String(x.cnpj).startsWith(origem.slice(0, 8))) || empresas[0] || null;
      const capital = empresas.reduce((s, x) => s + (Number(x.capital_social) || 0), 0);
      const pessoas = [...new Map(
        rede.filter((v) => (v.socio_tipo || v.tipo_pessoa) !== 'PJ' && v.socio_nome)
          .map((v) => [v.socio_nome, v])
      ).values()].slice(0, 60);
      const ativos = [...empresas].sort((a, b) => (Number(b.capital_social) || 0) - (Number(a.capital_social) || 0));
      setRel({ alvo, capital, empresas: ativos, pessoas, doc: origem, grupoId: dados.grupoId, dados, tipos: tiposDeBem(empresas) });
      // Revisita: se já geramos a análise patrimonial deste CNPJ, carrega do cache.
      const cache = getCache(`patrimonial:${origem}`);
      if (cache) setAnalise(cache);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  async function gerarAnalise() {
    if (!rel) return;
    setAnalisando(true); setErroIA(null);
    try {
      const a = await analisePatrimonialIA(rel.grupoId, rel.dados);
      if (!a) setErroIA('A IA não está configurada (chave ausente).');
      else { setAnalise(a); setCache(`patrimonial:${rel.doc}`, a); }
    } catch (err) {
      setErroIA(err.message || 'Falha ao gerar a análise patrimonial.');
    } finally {
      setAnalisando(false);
    }
  }

  return (
    <div className="patrimonial result-fade">
      <div className="pat-hero">
        <div className="pat-ic"><Landmark size={26} /></div>
        <div>
          <div className="home-badge"><ScrollText size={13} /> Investigação de bens</div>
          <h1>Pesquisa Patrimonial</h1>
          <p>Localize <strong>bens, direitos e participações</strong> de um alvo e avalie <strong>sinais de blindagem e inadimplência</strong> — para cobranças, execuções, inventários e partilhas.</p>
        </div>
      </div>

      <form className="home-search pat-search" onSubmit={investigar}>
        <Search size={20} />
        <input value={doc} onChange={(e) => setDoc(mascararDoc(e.target.value))} placeholder="CNPJ do investigado…" inputMode="numeric" />
        <button className="btn" disabled={carregando || !doc}>
          {carregando ? <><Loader2 size={16} className="spin-ic" /> Investigando…</> : <>Investigar <ArrowRight size={16} /></>}
        </button>
      </form>

      {erro && <div className="pat-erro"><Info size={15} /> {erro}</div>}
      {carregando && (
        <div className="pat-loading"><Loader2 size={22} className="spin-ic" />
          <span>Varrendo bases públicas e levantando os bens do alvo<span className="dots" /></span>
        </div>
      )}

      {rel && !carregando && (
        <div className="pat-report anim-up">
          {/* Alvo */}
          <div className="pat-target">
            <div className="pt-ic"><FileSearch size={20} /></div>
            <div>
              <div className="pt-eyebrow">Alvo da investigação</div>
              <div className="pt-nome">{rel.alvo?.razao_social || 'Empresa'}</div>
              <div className="pt-doc">{formatCnpj(rel.doc)}</div>
            </div>
            <button className="btn btn-outline pt-open" onClick={() => onPesquisar?.(rel.doc)}>
              Ver mapa societário <ArrowRight size={15} />
            </button>
          </div>

          {/* Números */}
          <div className="pat-stats">
            <div className="pat-stat"><div className="ps-ic"><Building2 size={18} /></div>
              <div className="ps-val">{rel.empresas.length}</div><div className="ps-lbl">Participações societárias</div></div>
            <div className="pat-stat"><div className="ps-ic"><Coins size={18} /></div>
              <div className="ps-val" title={brlExato(rel.capital)}>{brlCompacto(rel.capital)}</div><div className="ps-lbl">Base patrimonial estimada</div></div>
            <div className="pat-stat"><div className="ps-ic"><Users size={18} /></div>
              <div className="ps-val">{rel.pessoas.length}</div><div className="ps-lbl">Pessoas ligadas (alvos PF)</div></div>
          </div>

          {/* Tipos de bem indicados */}
          {rel.tipos.length > 0 && (
            <div className="pat-block">
              <div className="pat-block-h"><ListChecks size={16} /> Tipos de bem indicados pelo portfólio</div>
              <div className="pat-tipos">
                {rel.tipos.map((t) => {
                  const Ic = CAT_IC[t.cat] || Building2;
                  return <span key={t.cat} className={`pat-tipo cat-${t.cat}`}><Ic size={14} /> {t.bem} <b>{t.qtd}</b></span>;
                })}
              </div>
              <div className="pat-note"><Info size={13} /> Indícios pela natureza das empresas — imobiliárias sugerem imóveis, agropecuárias sugerem terras. Confirmação exige cartório/órgão competente.</div>
            </div>
          )}

          {/* Análise Patrimonial por IA */}
          <div className="pat-ia">
            <div className="pat-ia-head">
              <div className="pat-ia-id">
                <div className={`ai-orb${analisando ? ' live' : ''}`}><Sparkles size={18} /></div>
                <div>
                  <div className="pat-ia-t">Análise patrimonial por IA</div>
                  <div className="pat-ia-s">
                    {analisando ? <>Buscando dívidas, execuções e sinais de blindagem na web<span className="dots" /></>
                      : 'Perfil de bens, blindagem patrimonial e situação financeira pública'}
                  </div>
                </div>
              </div>
              {!analise && !analisando && <button className="btn" onClick={gerarAnalise}><Sparkles size={16} /> Gerar análise</button>}
              {analise && <span className="chip"><CheckCircle2 size={13} /> Concluída</span>}
            </div>
            {analisando && <div className="ai-progress" />}
            {erroIA && <div className="pat-erro" style={{ marginTop: 12 }}><AlertTriangle size={15} /> {erroIA}</div>}

            {analise && (
              <div className="pat-ia-body anim-up">
                <p className="pat-perfil">{analise.perfil}</p>
                {analise.base_estimada && <p className="pat-sub">{analise.base_estimada}</p>}

                {analise.ativos_indicados?.length > 0 && (
                  <div className="pat-ia-sec">
                    <div className="r-block-label"><Coins size={13} /> Ativos indicados</div>
                    <div className="pat-ativos">
                      {analise.ativos_indicados.map((a, i) => (
                        <div key={i} className="pat-ativo">
                          <div className="pa2-tipo">{a.tipo}</div>
                          <div className="pa2-ind">{a.indicio}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {analise.sinais?.length > 0 && (
                  <div className="pat-ia-sec">
                    <div className="r-block-label"><ShieldAlert size={13} /> Sinais de atenção</div>
                    <div className="pat-sinais">
                      {analise.sinais.map((s, i) => {
                        const S = SINAL[s.tipo] || SINAL.info;
                        const Ic = S.ic;
                        return (
                          <div key={i} className={`pat-sinal sinal-${s.tipo}`}>
                            <span className="sn-ic"><Ic size={15} /></span>
                            <span className="sn-txt">{s.texto}</span>
                            <span className={`conf-badge ${s.confianca}`}><ShieldCheck size={11} /> {CONF_LBL[s.confianca] || 'Confiança média'}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {analise.passos?.length > 0 && (
                  <div className="pat-ia-sec">
                    <div className="r-block-label"><ListChecks size={13} /> Próximos passos</div>
                    <ul className="pat-passos">
                      {analise.passos.map((p, i) => <li key={i}><ChevronRight size={13} /> {p}</li>)}
                    </ul>
                  </div>
                )}

                {analise.ressalva && <div className="pat-note"><Info size={13} /> {analise.ressalva}</div>}
              </div>
            )}
          </div>

          {/* Participações (bens societários) classificadas */}
          <div className="pat-block">
            <div className="pat-block-h"><Building2 size={16} /> Participações societárias ({rel.empresas.length})</div>
            <div className="pat-assets">
              {rel.empresas.map((emp) => {
                const cat = classificarBem(emp.razao_social);
                const Ic = CAT_IC[cat] || Building2;
                return (
                  <div key={emp.cnpj} className="pat-asset">
                    <div className={`pa-ic cat-${cat}`}><Ic size={16} /></div>
                    <div className="pa-main">
                      <div className="pa-nome">{emp.razao_social}<span className={`pa-cat cat-${cat}`}>{CATEGORIAS[cat].rotulo}</span></div>
                      <div className="pa-doc">{formatCnpj(emp.cnpj)}</div>
                    </div>
                    <div className="pa-cap">{brl(emp.capital_social)}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pessoas ligadas */}
          {rel.pessoas.length > 0 && (
            <div className="pat-block">
              <div className="pat-block-h"><Users size={16} /> Pessoas físicas ligadas ({rel.pessoas.length})</div>
              <div className="pat-people">
                {rel.pessoas.map((p, i) => <span key={i} className="pat-person"><Users size={13} /> {p.socio_nome}</span>)}
              </div>
              <div className="pat-note"><Info size={13} /> Titulares em potencial de bens pessoais — investigação individual exige o CPF e fontes específicas.</div>
            </div>
          )}

          {/* Nota única sobre fontes pagas / judiciais */}
          <div className="pat-paid">
            <Scale size={16} />
            <div>
              <strong>Dados complementares</strong> — imóveis (matrículas em cartórios), veículos (Detran/RENAVAM),
              contas e aplicações (SISBAJUD), protestos e processos judiciais — exigem <strong>fontes pagas ou ordem judicial</strong>.
              Esta ferramenta cobre a investigação em <strong>bases públicas gratuitas</strong>.
            </div>
          </div>
        </div>
      )}

      {/* Estado inicial */}
      {!rel && !carregando && (
        <div className="pat-intro">
          <div className="pat-intro-item"><Building2 size={16} /> Participações e base patrimonial estimada</div>
          <div className="pat-intro-item"><Home size={16} /> Indícios de imóveis, terras e ativos financeiros</div>
          <div className="pat-intro-item"><ShieldAlert size={16} /> Sinais de blindagem e inadimplência (IA + web)</div>
          <div className="pat-intro-item"><Users size={16} /> Pessoas ligadas ao alvo</div>
          <div className="pat-note" style={{ marginTop: 4 }}><Info size={14} /> Fonte: Base de Dados Aberta do CNPJ (Receita Federal) + pesquisa na web por IA.</div>
        </div>
      )}
    </div>
  );
}
