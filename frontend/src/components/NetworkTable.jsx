import { useMemo, useState } from 'react';
import { Network, Search, ChevronRight, User, Building2 } from 'lucide-react';

/**
 * Rede societária AGRUPADA POR SÓCIO e colapsável: cada sócio aparece uma vez;
 * ao clicar na setinha, lista abaixo os vínculos (empresas) daquele sócio.
 */
export default function NetworkTable({ rede = [] }) {
  const [q, setQ] = useState('');
  const [abertos, setAbertos] = useState(() => new Set());

  const socios = useMemo(() => {
    const map = new Map();
    for (const r of rede) {
      const chave = (r.socio_documento || '') + '|' + (r.socio_nome || '');
      if (!map.has(chave)) {
        map.set(chave, { chave, nome: r.socio_nome || '(sem nome)', tipo: r.socio_tipo, vinculos: [] });
      }
      map.get(chave).vinculos.push({
        id: r.participacao_id,
        empresa: r.empresa_razao_social,
        qualificacao: r.qualificacao,
        entrada: r.data_entrada,
      });
    }
    return [...map.values()].sort((a, b) => b.vinculos.length - a.vinculos.length);
  }, [rede]);

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return socios;
    return socios.filter(
      (s) => s.nome.toLowerCase().includes(t) || s.vinculos.some((v) => v.empresa?.toLowerCase().includes(t))
    );
  }, [socios, q]);

  const toggle = (chave) =>
    setAbertos((prev) => {
      const n = new Set(prev);
      n.has(chave) ? n.delete(chave) : n.add(chave);
      return n;
    });

  return (
    <>
      <div className="section-head">
        <h3><Network size={18} /> Rede societária <span className="chip">{filtrados.length} sócios</span></h3>
        <div className="f-search" style={{ maxWidth: 280 }}>
          <Search size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar sócio ou empresa…" />
        </div>
      </div>

      <div className="socios">
        {filtrados.map((s) => {
          const aberto = abertos.has(s.chave);
          return (
            <div key={s.chave} className={`socio${aberto ? ' aberto' : ''}`}>
              <button className="socio-head" onClick={() => toggle(s.chave)} aria-expanded={aberto}>
                <ChevronRight size={16} className="chev" />
                <span className="socio-ic">{s.tipo === 'PJ' ? <Building2 size={15} /> : <User size={15} />}</span>
                <span className="socio-nome">{s.nome}</span>
                <span className={`pill ${s.tipo === 'PJ' ? 'pill-pj' : 'pill-pf'}`}>{s.tipo}</span>
                <span className="socio-count">{s.vinculos.length} {s.vinculos.length === 1 ? 'vínculo' : 'vínculos'}</span>
              </button>
              {aberto && (
                <div className="socio-vinculos">
                  {s.vinculos.map((v) => (
                    <div key={v.id} className="vinculo">
                      <Building2 size={13} />
                      <span className="v-empresa">{v.empresa}</span>
                      {v.qualificacao && <span className="v-qual">{v.qualificacao}</span>}
                      {v.entrada && <span className="v-data">desde {v.entrada}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
