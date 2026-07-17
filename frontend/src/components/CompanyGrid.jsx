import { useMemo, useState } from 'react';
import { Search, Building2, Landmark, Crown, MapPin, Star, Link2, Unlink, Boxes } from 'lucide-react';
import { formatCnpj, brl, tipoEmpresa } from '../lib/format.js';
import { calcularVinculos } from '../lib/vinculo.js';

// Normaliza razão social/nome p/ casar as "conhecidas" (só nome) com as da base.
const norm = (s) => String(s || '')
  .toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(S\.?A\.?|S\/A|LTDA|ME|EPP|EIRELI)\b/g, ' ')
  .replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const VINC = {
  direto: { ic: Link2, lbl: 'Ligação direta' },
  indireto: { ic: Unlink, lbl: 'Vínculo indireto' },
  publica: { ic: Boxes, lbl: 'Fonte pública' },
};

function CompanyCard({ e, index }) {
  // Card "fonte pública": só o nome (sem CNPJ/capital), reconhecida na web.
  if (e._publica) {
    return (
      <article className="ecard ecard-pub" style={{ animationDelay: `${Math.min(index * 40, 500)}ms` }}>
        <div className="ecard-top">
          <div className="e-ic"><Boxes size={20} /></div>
          <span className="vinc-chip publica"><Boxes size={11} /> Fonte pública</span>
        </div>
        <div className="e-name">{e.razao_social}</div>
        <div className="e-pub-note">Empresa/marca do grupo reconhecida publicamente — sem vínculo na base da Receita.</div>
      </article>
    );
  }

  const tipo = e.is_cnpj_mae ? 'holding' : tipoEmpresa(e.razao_social);
  const Ic = e.is_cnpj_mae ? Crown : tipo === 'holding' ? Landmark : Building2;
  const V = VINC[e._vinculo] || VINC.direto;
  const VIc = V.ic;

  return (
    <article className={`ecard${e.is_cnpj_mae ? ' is-mae' : ''}`} style={{ animationDelay: `${Math.min(index * 40, 500)}ms` }}>
      <div className="ecard-top">
        <div className="e-ic"><Ic size={20} /></div>
        {e.is_cnpj_mae
          ? <span className="badge-mae"><Star size={11} /> CONTROLADORA</span>
          : <span className={`vinc-chip ${e._vinculo}`}><VIc size={11} /> {V.lbl}</span>}
      </div>
      <div className="e-name">{e.razao_social || '(sem nome)'}</div>
      <div className="e-cnpj">{formatCnpj(e.cnpj)}</div>
      <div className="e-rows">
        <div className="e-row"><Landmark size={14} /> Capital <strong>{brl(e.capital_social)}</strong></div>
        {(e.municipio || e.uf) && (
          <div className="e-row"><MapPin size={14} /> {[e.municipio, e.uf].filter(Boolean).join(' / ')}</div>
        )}
      </div>
      <div className="scorebar">
        <div className="sb-top"><span>Relevância no grupo</span><span>{e._rel}%</span></div>
        <div className="sb-track"><div className="sb-fill" style={{ width: `${e._rel}%` }} /></div>
      </div>
    </article>
  );
}

/**
 * Grade unificada das empresas do grupo, agrupada por VÍNCULO:
 *   Ligação direta · Vínculo indireto · Fontes públicas (marcas conhecidas).
 */
export default function CompanyGrid({ empresas = [], rede = [], origemDoc = '', confiancas, conhecidas = [] }) {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('todas'); // todas | direto | indireto | publica

  const vinculos = useMemo(() => calcularVinculos(empresas, rede, origemDoc), [empresas, rede, origemDoc]);

  // Relevância: capital (log) + centralidade (sócios recorrentes).
  const relevancias = useMemo(() => {
    const capMax = Math.max(1, ...empresas.map((e) => Number(e.capital_social || 0)));
    const compMax = Math.max(1, ...empresas.filter((e) => !e.is_cnpj_mae).map((e) => confiancas?.get(e.cnpj)?.compartilhados || 0));
    const logCap = (v) => (v > 0 ? Math.log10(v + 1) / Math.log10(capMax + 1) : 0);
    const m = new Map();
    for (const e of empresas) {
      if (e.is_cnpj_mae) { m.set(e.cnpj, 100); continue; }
      const capScore = logCap(Number(e.capital_social || 0));
      const compScore = (confiancas?.get(e.cnpj)?.compartilhados || 0) / compMax;
      m.set(e.cnpj, Math.max(3, Math.round((0.55 * capScore + 0.45 * compScore) * 100)));
    }
    return m;
  }, [empresas, confiancas]);

  // Empresas conhecidas (só nome) que NÃO estão na base → cards "fonte pública".
  const publicas = useMemo(() => {
    const normsBase = empresas.map((e) => norm(e.razao_social)).filter(Boolean);
    return (conhecidas || [])
      .filter((nome) => {
        const n = norm(nome);
        if (n.length < 3) return false;
        return !normsBase.some((en) => en.includes(n) || n.includes(en));
      })
      .map((nome, i) => ({ cnpj: `pub-${i}`, razao_social: nome, _publica: true, _vinculo: 'publica' }));
  }, [empresas, conhecidas]);

  const enriquecidas = useMemo(
    () => empresas.map((e) => ({ ...e, _vinculo: vinculos.get(e.cnpj) || 'direto', _rel: relevancias.get(e.cnpj) ?? 0 })),
    [empresas, vinculos, relevancias]
  );

  const passa = (nome, cnpj) => {
    const t = q.trim().toLowerCase();
    return !t || `${nome || ''} ${cnpj || ''}`.toLowerCase().includes(t);
  };

  const diretas = useMemo(
    () => enriquecidas.filter((e) => e._vinculo === 'direto' && passa(e.razao_social, e.cnpj)).sort((a, b) => b._rel - a._rel),
    [enriquecidas, q]
  );
  const indiretas = useMemo(
    () => enriquecidas.filter((e) => e._vinculo === 'indireto' && passa(e.razao_social, e.cnpj)).sort((a, b) => b._rel - a._rel),
    [enriquecidas, q]
  );
  const pubs = useMemo(() => publicas.filter((p) => passa(p.razao_social)), [publicas, q]);

  const total = diretas.length + indiretas.length + pubs.length;
  const TABS = [
    { id: 'todas', lbl: 'Todas' },
    { id: 'direto', lbl: 'Ligação direta' },
    ...(indiretas.length ? [{ id: 'indireto', lbl: 'Vínculo indireto' }] : []),
    ...(pubs.length ? [{ id: 'publica', lbl: 'Fontes públicas' }] : []),
  ];
  const mostra = (grupo) => filtro === 'todas' || filtro === grupo;

  const Grupo = ({ id, titulo, sub, itens, startIndex }) => (mostra(id) && itens.length > 0) ? (
    <div className="grid-group">
      <div className={`grid-group-h g-${id}`}>
        {titulo} <span className="ggh-count">{itens.length}</span>
        {sub && <span className="ggh-sub">{sub}</span>}
      </div>
      <div className="grid">
        {itens.map((e, i) => <CompanyCard key={e.cnpj} e={e} index={startIndex + i} />)}
      </div>
    </div>
  ) : null;

  return (
    <>
      <div className="section-head">
        <h3><Building2 size={18} /> Empresas do grupo <span className="chip">{total}</span></h3>
      </div>

      <div className="filters" style={{ marginBottom: 16 }}>
        <div className="f-search">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nome ou CNPJ…" />
        </div>
        <div className="seg seg-vinc">
          {TABS.map((t) => (
            <button key={t.id} className={filtro === t.id ? 'on' : ''} onClick={() => setFiltro(t.id)}>{t.lbl}</button>
          ))}
        </div>
      </div>

      {total === 0 ? (
        <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--muted)' }}>
          Nenhuma empresa corresponde ao filtro.
        </div>
      ) : (
        <>
          <Grupo id="direto" titulo="Ligação direta" sub="empresas do investigado" itens={diretas} startIndex={0} />
          <Grupo id="indireto" titulo="Vínculo indireto" sub="via sócios secundários" itens={indiretas} startIndex={diretas.length} />
          <Grupo id="publica" titulo="Reconhecidas publicamente" sub="marcas/empresas do grupo (fontes públicas)" itens={pubs} startIndex={diretas.length + indiretas.length} />
        </>
      )}
    </>
  );
}
