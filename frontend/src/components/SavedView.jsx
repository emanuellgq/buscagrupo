import { Bookmark, Building2, Trash2, ArrowRight, Search } from 'lucide-react';
import { formatCnpj } from '../lib/format.js';

/** Tela de CNPJs salvos (favoritos). */
export default function SavedView({ salvos = [], onAbrir, onRemover, onVoltar }) {
  return (
    <div className="result-fade">
      {salvos.length === 0 ? (
        <div className="empty" style={{ minHeight: '48vh' }}><div>
          <div className="orb"><Bookmark size={34} /></div>
          <h2>Nenhum CNPJ salvo</h2>
          <p>Ao consultar um grupo, clique em <strong>Salvar</strong> no topo para guardá-lo aqui.</p>
        </div></div>
      ) : (
        <div className="saved-list">
          {salvos.map((s) => (
            <div key={s.documento} className="saved-item anim-up">
              <div className="saved-ic"><Building2 size={18} /></div>
              <button className="saved-main" onClick={() => onAbrir(s.documento)}>
                <div className="saved-nome">{s.nome}</div>
                <div className="saved-meta">
                  {formatCnpj(s.documento)}{s.grupo ? ` · ${s.grupo}` : ''}
                </div>
              </button>
              <button className="saved-open" title="Abrir" onClick={() => onAbrir(s.documento)}><ArrowRight size={16} /></button>
              <button className="saved-del" title="Remover" onClick={() => onRemover(s.documento)}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
