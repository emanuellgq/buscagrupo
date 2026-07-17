import { LayoutGrid, Building2, Network } from 'lucide-react';

// Abas do resultado — aparecem só após uma pesquisa, como abas de navegador.
const TABS = [
  { id: 'grupo', ic: LayoutGrid, label: 'Visão geral' },
  { id: 'empresas', ic: Building2, label: 'Empresas' },
  { id: 'rede', ic: Network, label: 'Rede societária' },
];

export default function ResultTabs({ view, onSelect, contagens = {} }) {
  return (
    <div className="tabbar" role="tablist">
      {TABS.map((t) => {
        const Ic = t.ic;
        const n = contagens[t.id];
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={view === t.id}
            className={`tab${view === t.id ? ' on' : ''}`}
            onClick={() => onSelect(t.id)}
          >
            <Ic size={15} /> {t.label}
            {n != null && <span className="tab-count">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}
