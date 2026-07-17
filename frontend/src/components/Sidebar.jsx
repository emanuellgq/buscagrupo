import { useEffect, useState } from 'react';
import { Building2, Clock, ShieldCheck, Network, X, Bookmark, Home, Landmark, Settings, Gavel, Scale } from 'lucide-react';
import { mascararDoc } from '../lib/format.js';
import { getMeta } from '../api.js';

const LOGO_LIGHT = '/logo.png';
const LOGO_DARK = '/logo-branca.png';

const fmtData = (s) => {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : s;
};

/**
 * Sidebar: logo, navegação e histórico. A pesquisa mora na Página Inicial
 * (hero), então não há campo de busca duplicado aqui.
 */
export default function Sidebar({
  historico = [], onHistorico, onRemover, onLimpar,
  logoOk, setLogoOk, view, onNav, salvosCount = 0, open = false, tema = 'light',
}) {
  const navCls = (id) => `nav-item${view === id ? ' active' : ''}`;
  const LOGO_SRC = tema === 'dark' ? LOGO_DARK : LOGO_LIGHT;
  const [receitaData, setReceitaData] = useState(null);
  useEffect(() => { getMeta().then((m) => setReceitaData(m?.receita_data || null)); }, []);
  return (
    <aside className={`sidebar${open ? ' open' : ''}`}>
      {/* Logo */}
      <div className="brand">
        {logoOk ? (
          <img src={LOGO_SRC} alt="Santiago Advogados" onError={() => setLogoOk(false)} />
        ) : (
          <div className="brand-fallback">
            <div className="brand-mark"><Network size={18} /></div>
            <div>
              <div className="brand-name">BuscaGrupo</div>
              <div className="brand-sub">Grupos econômicos</div>
            </div>
          </div>
        )}
        <img src={LOGO_SRC} alt="" style={{ display: 'none' }} onLoad={() => setLogoOk(true)} />
      </div>

      {/* Navegação */}
      <nav className="nav">
        <button className={navCls('home')} onClick={() => onNav('home')}>
          <Home size={17} /> Página Inicial
        </button>

        <div className="nav-label sec"><Gavel size={13} /> Ferramentas</div>
        <button className={navCls('patrimonial')} onClick={() => onNav('patrimonial')}>
          <Landmark size={17} /> Pesquisa Patrimonial
        </button>
        <button className={navCls('salvos')} onClick={() => onNav('salvos')}>
          <Bookmark size={17} /> Salvos
          {salvosCount > 0 && <span className="nav-badge">{salvosCount}</span>}
        </button>
        <button className={navCls('config')} onClick={() => onNav('config')}>
          <Settings size={17} /> Configurações
        </button>
      </nav>

      {/* Histórico */}
      {historico.length > 0 && (
        <div style={{ minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="nav-label">
            <Clock size={13} /> Recentes
            <button className="lbl-action" onClick={onLimpar} title="Limpar histórico">Limpar</button>
          </div>
          <div className="history">
            {historico.map((h) => (
              <div key={h.documento} className="history-item">
                <button className="hi-main" title={h.documento} onClick={() => onHistorico(h.documento)}>
                  <span className="hi-name"><Building2 size={14} /> {h.nome}</span>
                  <span className="hi-doc">{mascararDoc(h.documento)}</span>
                </button>
                <button
                  className="hi-del"
                  title="Remover do histórico"
                  aria-label="Remover do histórico"
                  onClick={() => onRemover(h.documento)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="side-foot">
        <div className="sf-line">
          <ShieldCheck size={14} />
          Base aberta da Receita Federal{receitaData ? ` · dados de ${fmtData(receitaData)}` : ''}. Grupos identificados por IA.
        </div>
        <div className="sf-line sf-legal">
          <Scale size={14} />
          Ferramenta de apoio à decisão — informações de fontes públicas/IA, a conferir. Não é certidão nem parecer. Uso conforme a LGPD.
        </div>
        <div className="sf-author">Feito por: Emanuel Quintela</div>
      </div>
    </aside>
  );
}
