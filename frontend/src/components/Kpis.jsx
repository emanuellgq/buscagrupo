import { useEffect, useState } from 'react';
import { Building2, Users, Landmark, Network, PieChart } from 'lucide-react';
import { brlCompacto, brlExato } from '../lib/format.js';

/** Número que "sobe" suavemente até o valor final (ease-out cúbico). */
function CountUp({ value, suffix = '' }) {
  const n = Number(value);
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(n)) return undefined;
    // Aba oculta: rAF não roda — mostra o valor final direto.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') { setV(n); return undefined; }
    let raf;
    const t0 = performance.now();
    const dur = 850;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - (1 - p) ** 3;
      setV(Math.round(n * e));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Garantia: aconteça o que acontecer (aba perde foco no meio), termina no valor certo.
    const fim = setTimeout(() => { cancelAnimationFrame(raf); setV(n); }, dur + 150);
    return () => { cancelAnimationFrame(raf); clearTimeout(fim); };
  }, [n]);
  if (!Number.isFinite(n)) return value;
  return <>{v.toLocaleString('pt-BR')}{suffix}</>;
}

/** Painel de métricas resumidas do grupo (KPIs), antes da lista de empresas. */
export default function Kpis({ grupo, empresas = [], rede = [] }) {
  // concentração: % do capital na maior empresa (proxy de concentração societária)
  const capitais = empresas.map((e) => Number(e.capital_social || 0));
  const total = capitais.reduce((a, b) => a + b, 0);
  const maior = Math.max(0, ...capitais);
  const concentracao = total > 0 ? Math.round((maior / total) * 100) : 0;
  const capitalTotal = total;

  const items = [
    { ic: Building2, val: empresas.length, lbl: 'Empresas no grupo' },
    { ic: Users, val: new Set(rede.map((r) => r.socio_nome)).size, lbl: 'Sócios identificados' },
    { ic: Landmark, val: brlCompacto(capitalTotal), lbl: 'Capital consolidado', title: brlExato(capitalTotal), fixo: true },
    { ic: Network, val: rede.length, lbl: 'Vínculos societários' },
    { ic: PieChart, val: concentracao, suffix: '%', lbl: 'Concentração (maior empresa)' },
  ];

  return (
    <div className="kpis">
      {items.map((it, i) => {
        const Ic = it.ic;
        return (
          <div key={it.lbl} className="kpi anim-up" style={{ animationDelay: `${i * 60}ms` }}>
            <div className="k-ic"><Ic size={18} /></div>
            <div className="k-val" title={it.title}>
              {it.fixo ? it.val : <CountUp value={it.val} suffix={it.suffix || ''} />}
            </div>
            <div className="k-lbl">{it.lbl}</div>
          </div>
        );
      })}
    </div>
  );
}
