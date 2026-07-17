import { useEffect, useRef, useState } from 'react';
import {
  Search, Download, Share2, Star, RotateCcw, Bookmark, RefreshCw,
  UserCircle2, LogOut, User as UserIcon, Landmark, Settings,
} from 'lucide-react';
import Button from './Button.jsx';

// Breadcrumb + ícone por aba. Nas telas de resultado o header NÃO repete o nome
// do grupo (já em destaque no hero abaixo) — mostra a marca/seção.
const CRUMB = {
  grupo: { ic: Search, trail: 'Pesquisa', fixo: 'BuscaGrupo' },
  empresas: { ic: Search, trail: 'Pesquisa', fixo: 'BuscaGrupo' },
  rede: { ic: Search, trail: 'Pesquisa', fixo: 'BuscaGrupo' },
  patrimonial: { ic: Landmark, trail: 'Ferramentas', fixo: 'Pesquisa Patrimonial' },
  salvos: { ic: Bookmark, trail: 'Ferramentas', fixo: 'CNPJs salvos' },
  config: { ic: Settings, trail: 'Conta', fixo: 'Configurações' },
  perfil: { ic: UserCircle2, trail: 'Conta', fixo: 'Meu perfil' },
};

export default function Topbar({
  view, titulo, mostrarAcoes, salvo, onNova, onSalvar, onCompartilhar, onExport, onVerSalvos, onAtualizar, onVerPerfil,
  user, onLogout,
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setMenu(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const c = CRUMB[view] || CRUMB.grupo;
  const Ic = c.ic;
  const title = c.fixo || titulo || 'Resultado';

  return (
    <header className="topbar">
      <div className="crumb">
        <div className="badge-ic"><Ic size={18} /></div>
        <div className="crumb-text">
          <div className="crumb-trail">{c.trail}</div>
          <div className="crumb-title">{title}</div>
        </div>
      </div>

      <div className="topbar-actions">
        <div className="usermenu" ref={ref}>
          <button className="btn btn-outline btn-icon" title="Conta" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu}>
            <UserCircle2 size={18} />
          </button>
          {menu && (
            <div className="usermenu-pop anim-scale" role="menu">
              <div className="um-head">
                <div className="um-avatar"><UserCircle2 size={22} /></div>
                <div>
                  <div className="um-name">{user || 'Usuário'}</div>
                  <div className="um-role">Conta</div>
                </div>
              </div>
              <button className="um-item" role="menuitem" onClick={() => { setMenu(false); onVerPerfil?.(); }}><UserIcon size={15} /> Ver perfil</button>
              <button className="um-item danger" role="menuitem" onClick={() => { setMenu(false); onLogout?.(); }}><LogOut size={15} /> Desconectar</button>
            </div>
          )}
        </div>

        {mostrarAcoes && (
          <>
            <Button variant={salvo ? 'primary' : 'outline'} size="sm" icon={Star} onClick={onSalvar} title={salvo ? 'Remover dos salvos' : 'Salvar'} className={salvo ? 'btn-salvo' : ''}>
              <span className="hide-sm">{salvo ? 'Salvo' : 'Salvar'}</span>
            </Button>
            <Button variant="outline" size="sm" icon={Share2} onClick={onCompartilhar} title="Compartilhar consulta" className="hide-sm" />
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={onAtualizar} title="Atualizar (refazer a consulta com dados novos)" className="hide-sm" />
            <Button variant="outline" size="sm" icon={Download} onClick={onExport} className="hide-sm">Exportar</Button>
            <Button size="sm" icon={RotateCcw} onClick={onNova} title="Voltar ao início">
              <span className="hide-xs">Nova consulta</span>
            </Button>
          </>
        )}
        {!mostrarAcoes && (
          <Button size="sm" icon={RotateCcw} onClick={onNova} title="Nova consulta">
            <span className="hide-xs">Nova consulta</span>
          </Button>
        )}
      </div>
    </header>
  );
}
