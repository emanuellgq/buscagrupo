import { useState } from 'react';
import { Network, User, Lock, LogIn, AlertTriangle, Sun, Moon } from 'lucide-react';
import { setAuth } from '../lib/auth.js';

const BASE = import.meta.env.VITE_API_URL || '/api';

export default function Login({ onSuccess, tema, setTema }) {
  const [user, setUser] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErro(null); setCarregando(true);
    try {
      const resp = await fetch(`${BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: user.trim(), senha }),
      });
      if (!resp.ok) {
        const { erro } = await resp.json().catch(() => ({}));
        throw new Error(erro || 'Falha no login');
      }
      const auth = await resp.json();
      setAuth(auth);
      onSuccess(auth);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  const toggleTema = () => setTema(tema === 'light' ? 'dark' : 'light');

  return (
    <div className="login-wrap">
      {/* Botão de Tema flutuante (Canto Superior Direito) */}
      <button className="login-theme-btn" onClick={toggleTema} aria-label="Alternar tema">
        {tema === 'light' ? <Moon size={18} /> : <Sun size={18} />}
      </button>

      <div className="login-branding">
        <div className="glow-layer"></div>
        <div className="lb-content">
          <div className="lb-logo">
            <img 
              src={tema === 'light' ? "/logo.png" : "/logo-branca.png"} 
              alt="Santiago Advogados Associados" 
              className="lb-logo-img" 
            />
          </div>
          <div className="lb-hero anim-scale">
            <div className="lb-monitor anim-float">
              <div className="monitor-frame">
                <img src="/print.png" alt="Interface BuscaGrupo" className="monitor-screen" />
              </div>
              <div className="monitor-stand"></div>
              <div className="monitor-base"></div>
            </div>
          </div>
          <div className="lb-text anim-up">
            <h2>Mapeamento Inteligente</h2>
            <p>Inteligência corporativa e due diligence avançada no rastreio de teias societárias e grupos econômicos.</p>
          </div>
        </div>
      </div>

      <div className="login-access">
        <div className="login-card anim-up" style={{ animationDelay: '0.1s' }}>
          <div className="login-brand">
            <div className="login-mark"><Network size={22} /></div>
            <div>
              <div className="login-title">Área de login</div>
              <div className="login-sub">Acesso à plataforma</div>
            </div>
          </div>

          <form onSubmit={submit} className="login-form">
            <label className="login-field">
              <User size={16} />
              <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Usuário" autoFocus autoComplete="username" />
            </label>
            <label className="login-field">
              <Lock size={16} />
              <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" autoComplete="current-password" />
            </label>

            {erro && <div className="login-erro"><AlertTriangle size={15} /> {erro}</div>}

            <button className="btn" disabled={carregando || !user || !senha} style={{ width: '100%', marginTop: 4 }}>
              <LogIn size={16} /> {carregando ? 'Entrando…' : 'Entrar'}
            </button>
          </form>

          <div className="login-foot">
            Acesso restrito e monitorado. Contas criadas pela administração.<br />
            Ferramenta de apoio à decisão — dados de fontes públicas/IA, a conferir. Uso conforme a LGPD.
          </div>
        </div>
        <div className="login-author">Feito por: Emanuel Quintela</div>
      </div>
    </div>
  );
}
