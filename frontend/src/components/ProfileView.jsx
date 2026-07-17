import { useEffect, useState } from 'react';
import { UserCircle2, Lock, Check, AlertTriangle, History, Building2 } from 'lucide-react';
import { req, getAuditoria } from '../api.js';
import { mascararDoc } from '../lib/format.js';

const fmtDataHora = (s) => {
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const NIVEL = { operador: 1, supervisor: 2, admin: 3 };

/** Meu perfil — dados da conta + troca de senha + auditoria (supervisor+). */
export default function ProfileView({ user, nome, role }) {
  const podeAuditoria = (NIVEL[role] || 0) >= NIVEL.supervisor;
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [msg, setMsg] = useState(null); // {tipo, texto}
  const [carregando, setCarregando] = useState(false);
  const [registros, setRegistros] = useState(null); // auditoria

  useEffect(() => { if (podeAuditoria) getAuditoria().then((r) => setRegistros(r || [])); }, [podeAuditoria]);

  async function trocarSenha(e) {
    e.preventDefault();
    setMsg(null);
    if (nova.length < 4) return setMsg({ tipo: 'erro', texto: 'A nova senha deve ter ao menos 4 caracteres.' });
    if (nova !== confirma) return setMsg({ tipo: 'erro', texto: 'A confirmação não confere.' });
    setCarregando(true);
    try {
      const resp = await req('/change-password', { method: 'POST', body: { atual, nova } });
      if (!resp.ok) {
        const { erro } = await resp.json().catch(() => ({}));
        throw new Error(erro || 'Falha ao trocar a senha');
      }
      setMsg({ tipo: 'ok', texto: 'Senha alterada com sucesso.' });
      setAtual(''); setNova(''); setConfirma('');
    } catch (err) {
      setMsg({ tipo: 'erro', texto: err.message });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="settings result-fade">
      <div className="section-head"><h3><UserCircle2 size={18} /> Meu perfil</h3></div>

      {/* Identidade */}
      <div className="set-card">
        <div className="prof-head">
          <div className="prof-avatar"><UserCircle2 size={30} /></div>
          <div>
            <div className="prof-name">{nome || user || 'Usuário'}</div>
            <div className="prof-user">@{user}</div>
          </div>
        </div>
      </div>

      {/* Senha */}
      <div className="set-card">
        <div className="set-card-h"><Lock size={16} /> Alterar senha</div>
        <p className="set-desc">Mantenha o acesso seguro. A nova senha passa a valer imediatamente.</p>
        <form className="set-form" onSubmit={trocarSenha}>
          <input type="password" placeholder="Senha atual" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" />
          <input type="password" placeholder="Nova senha" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" />
          <input type="password" placeholder="Confirmar nova senha" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" />
          {msg && (
            <div className={`set-msg ${msg.tipo}`}>
              {msg.tipo === 'ok' ? <Check size={15} /> : <AlertTriangle size={15} />} {msg.texto}
            </div>
          )}
          <button className="btn" disabled={carregando || !atual || !nova || !confirma} style={{ alignSelf: 'flex-start' }}>
            {carregando ? 'Salvando…' : 'Salvar nova senha'}
          </button>
        </form>
      </div>

      {/* Auditoria (LGPD) — supervisor+ */}
      {podeAuditoria && (
      <div className="set-card">
        <div className="set-card-h"><History size={16} /> Registro de consultas</div>
        <p className="set-desc">Trilha de auditoria — quem consultou qual CNPJ e quando (últimas 100).</p>
        {registros === null ? (
          <div className="set-desc">Carregando…</div>
        ) : registros.length === 0 ? (
          <div className="set-desc">Nenhuma consulta registrada ainda.</div>
        ) : (
          <div className="audit-list">
            {registros.map((r, i) => (
              <div key={i} className="audit-row">
                <span className="au-ic"><Building2 size={14} /></span>
                <span className="au-doc">{mascararDoc(r.documento_origem)}</span>
                <span className="au-user">{r.usuario || '—'}</span>
                <span className="au-time">{fmtDataHora(r.iniciado_em)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
