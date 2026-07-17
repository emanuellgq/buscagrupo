import { Settings, Sun, Moon, Check, Palette } from 'lucide-react';
import UsuariosAdmin from './UsuariosAdmin.jsx';

/** Configurações — tema (todos) + gestão de usuários (só admin). */
export default function SettingsView({ tema, setTema, role, user }) {
  return (
    <div className="settings result-fade">
      <div className="section-head"><h3><Settings size={18} /> Configurações</h3></div>

      <div className="set-card">
        <div className="set-card-h"><Palette size={16} /> Aparência</div>
        <p className="set-desc">Escolha o tema da interface.</p>
        <div className="theme-toggle">
          <button className={`theme-opt${tema === 'light' ? ' on' : ''}`} onClick={() => setTema('light')}>
            <Sun size={18} /> Claro {tema === 'light' && <Check size={15} />}
          </button>
          <button className={`theme-opt${tema === 'dark' ? ' on' : ''}`} onClick={() => setTema('dark')}>
            <Moon size={18} /> Escuro {tema === 'dark' && <Check size={15} />}
          </button>
        </div>
      </div>

      {role === 'admin' && <UsuariosAdmin currentUser={user} />}
    </div>
  );
}
