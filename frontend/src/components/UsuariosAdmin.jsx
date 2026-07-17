import { useEffect, useState } from 'react';
import { UserPlus, Trash2, KeyRound, Check, AlertTriangle, ShieldCheck, Eye, ShieldAlert, X } from 'lucide-react';
import { listarUsuarios, criarUsuario, editarUsuario, excluirUsuario } from '../api.js';

const ROLES = [
  { id: 'operador', lbl: 'Operador', desc: 'Só consultas', ic: Eye },
  { id: 'supervisor', lbl: 'Supervisor', desc: 'Consultas + auditoria', ic: ShieldAlert },
  { id: 'admin', lbl: 'Administrador', desc: 'Tudo + usuários', ic: ShieldCheck },
];
const roleInfo = (id) => ROLES.find((r) => r.id === id) || ROLES[0];

/** Gerenciamento de usuários (visível só para admin). */
export default function UsuariosAdmin({ currentUser }) {
  const [usuarios, setUsuarios] = useState(null);
  const [msg, setMsg] = useState(null); // {tipo, texto}
  const [novo, setNovo] = useState({ user: '', nome: '', senha: '', role: 'operador' });
  const [criando, setCriando] = useState(false);
  const [resetUser, setResetUser] = useState(null); // login em reset de senha
  const [novaSenha, setNovaSenha] = useState('');

  const carregar = () => listarUsuarios().then(setUsuarios);
  useEffect(() => { carregar(); }, []);

  const flash = (tipo, texto) => { setMsg({ tipo, texto }); setTimeout(() => setMsg(null), 4000); };

  async function adicionar(e) {
    e.preventDefault();
    setCriando(true);
    try {
      await criarUsuario(novo);
      setNovo({ user: '', nome: '', senha: '', role: 'operador' });
      flash('ok', 'Usuário criado.');
      carregar();
    } catch (err) { flash('erro', err.message); }
    finally { setCriando(false); }
  }

  async function mudarRole(user, role) {
    try { await editarUsuario(user, { role }); flash('ok', 'Papel atualizado.'); carregar(); }
    catch (err) { flash('erro', err.message); carregar(); }
  }

  async function salvarSenha() {
    try { await editarUsuario(resetUser, { senha: novaSenha }); flash('ok', 'Senha redefinida.'); setResetUser(null); setNovaSenha(''); }
    catch (err) { flash('erro', err.message); }
  }

  async function remover(user) {
    if (!window.confirm(`Excluir o usuário "${user}"? Esta ação não pode ser desfeita.`)) return;
    try { await excluirUsuario(user); flash('ok', 'Usuário excluído.'); carregar(); }
    catch (err) { flash('erro', err.message); }
  }

  return (
    <div className="set-card">
      <div className="set-card-h"><UserPlus size={16} /> Usuários</div>
      <p className="set-desc">Crie contas e defina o papel de cada uma. As alterações valem imediatamente.</p>

      {/* Novo usuário */}
      <form className="usr-novo" onSubmit={adicionar}>
        <input placeholder="Login (ex.: joao.silva)" value={novo.user} onChange={(e) => setNovo({ ...novo, user: e.target.value })} autoComplete="off" />
        <input placeholder="Nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} autoComplete="off" />
        <input type="password" placeholder="Senha" value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} autoComplete="new-password" />
        <select value={novo.role} onChange={(e) => setNovo({ ...novo, role: e.target.value })}>
          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.lbl} — {r.desc}</option>)}
        </select>
        <button className="btn" disabled={criando || !novo.user || !novo.senha}>
          <UserPlus size={15} /> {criando ? 'Criando…' : 'Adicionar'}
        </button>
      </form>

      {msg && (
        <div className={`set-msg ${msg.tipo}`} style={{ marginTop: 12 }}>
          {msg.tipo === 'ok' ? <Check size={15} /> : <AlertTriangle size={15} />} {msg.texto}
        </div>
      )}

      {/* Lista */}
      <div className="usr-lista">
        {usuarios === null ? (
          <div className="set-desc">Carregando…</div>
        ) : usuarios.length === 0 ? (
          <div className="set-desc">Nenhum usuário.</div>
        ) : usuarios.map((u) => {
          const RIc = roleInfo(u.role).ic;
          const eu = u.user === currentUser;
          const rootProtegido = u.root && !eu; // superusuário visto por outro admin
          return (
            <div key={u.user} className="usr-row">
              <div className={`usr-av role-${u.role}`}><RIc size={16} /></div>
              <div className="usr-id">
                <div className="usr-nome">
                  {u.nome} {eu && <span className="usr-eu">você</span>}
                  {u.root && <span className="usr-root" title="Administrador principal — protegido"><ShieldCheck size={11} /> principal</span>}
                </div>
                <div className="usr-login">@{u.user}</div>
              </div>

              {resetUser === u.user ? (
                <div className="usr-reset">
                  <input type="password" placeholder="Nova senha" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} autoFocus />
                  <button className="btn btn-sm" onClick={salvarSenha} disabled={novaSenha.length < 4}>Salvar</button>
                  <button className="icon-btn" title="Cancelar" onClick={() => { setResetUser(null); setNovaSenha(''); }}><X size={15} /></button>
                </div>
              ) : (
                <>
                  <select
                    className={`usr-role role-${u.role}`}
                    value={u.role}
                    disabled={eu || u.root}
                    title={u.root ? 'O papel do administrador principal é sempre admin' : eu ? 'Você não pode alterar o próprio papel' : 'Alterar papel'}
                    onChange={(e) => mudarRole(u.user, e.target.value)}
                  >
                    {ROLES.map((r) => <option key={r.id} value={r.id}>{r.lbl}</option>)}
                  </select>
                  <button className="icon-btn" title={rootProtegido ? 'Só o próprio administrador principal pode' : 'Redefinir senha'} disabled={rootProtegido} onClick={() => { setResetUser(u.user); setNovaSenha(''); }}><KeyRound size={15} /></button>
                  <button className="icon-btn danger" title={u.root ? 'O administrador principal não pode ser excluído' : eu ? 'Você não pode se excluir' : 'Excluir'} disabled={eu || u.root} onClick={() => remover(u.user)}><Trash2 size={15} /></button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
