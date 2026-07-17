// =============================================================================
// App — shell premium. Sidebar + Topbar + telas (home, resultado, patrimonial,
// salvos, configurações). Login gate, tema claro/escuro, favoritos, Ctrl+K.
// =============================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Sparkles, Bookmark, Menu } from 'lucide-react';
import { buscarGrupo, resolverGrupoIA } from './api.js';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import ResultView from './components/ResultView.jsx';
import ResultTabs from './components/ResultTabs.jsx';
import HomeView from './components/HomeView.jsx';
import PatrimonialView from './components/PatrimonialView.jsx';
import SettingsView from './components/SettingsView.jsx';
import ProfileView from './components/ProfileView.jsx';
import SavedView from './components/SavedView.jsx';
import Login from './components/Login.jsx';
import ConsultaLoading from './components/ConsultaLoading.jsx';
import BackgroundDeco from './components/BackgroundDeco.jsx';
import { ToastProvider, useToast } from './components/Toast.jsx';
import { getAuth, clearAuth } from './lib/auth.js';
import { getCache, setCache, delCache } from './lib/resultCache.js';

const HIST_KEY = 'buscagrupo:historico';
const SAVE_KEY = 'buscagrupo:salvos';
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const nomePesquisada = (dados) => {
  const doc = String(dados?.grupo?.documento_origem || '').replace(/\D/g, '');
  return dados?.empresas?.find((e) => e.cnpj === doc)?.razao_social || dados?.grupo?.nome || doc;
};
const RESULT_VIEWS = ['grupo', 'empresas', 'rede'];

function Workspace({ auth, onLogout, tema, setTema }) {
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [aval, setAval] = useState(null); // resolução IA: nome do grupo + confiança
  const [historico, setHistorico] = useState(() => load(HIST_KEY));
  const [salvos, setSalvos] = useState(() => load(SAVE_KEY));
  const [tituloIA, setTituloIA] = useState(null);
  const [view, setView] = useState('home'); // home | grupo | empresas | rede | patrimonial | salvos | config
  const [logoOk, setLogoOk] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const searchRef = useRef(null);
  const toast = useToast();
  const navegar = (v) => { setView(v); setDrawer(false); };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setView('home'); setDrawer(false);
        setTimeout(() => { searchRef.current?.focus(); searchRef.current?.select(); }, 60);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const registrarHistorico = useCallback((d, dados) => {
    const item = { documento: d, nome: nomePesquisada(dados), em: Date.now() };
    setHistorico((prev) => {
      const novo = [item, ...prev.filter((h) => h.documento !== d)].slice(0, 12);
      localStorage.setItem(HIST_KEY, JSON.stringify(novo));
      return novo;
    });
  }, []);

  const revelar = useCallback((d, final, ia) => {
    setResultado(final);
    setAval(ia);
    setTituloIA(ia?.situacao === 'consolidado' && ia.nome ? ia.nome : null);
    registrarHistorico(d, final);
  }, [registrarHistorico]);

  const pesquisar = useCallback(async (documento, { forcar = false } = {}) => {
    const d = String(documento).replace(/\D/g, '');
    if (!d) return;
    setErro(null); setResultado(null); setAval(null); setTituloIA(null); setView('grupo'); setDrawer(false);

    // CACHE: revisita do histórico/salvos reaproveita o resultado — sem gastar token.
    if (!forcar) {
      const hit = getCache(`main:${d}`);
      if (hit?.dados) {
        setCarregando(false);
        revelar(d, hit.dados, hit.aval);
        return;
      }
    } else {
      // Atualização forçada: invalida também as análises em cache deste CNPJ.
      delCache(`main:${d}`, `analise:${d}`, `patrimonial:${d}`);
    }

    setCarregando(true);
    try {
      // 1) Teia societária (base da Receita).
      const dados = await buscarGrupo(d);
      // 2) IA + web: identifica o grupo e depura falsos positivos — antes de revelar.
      let ia = null;
      try { ia = await resolverGrupoIA(dados.grupoId, dados); } catch { ia = null; }
      // 3) Aplica a depuração dos falsos positivos.
      let final = dados;
      const rej = new Set(ia?.rejeitados || []);
      if (rej.size) {
        final = {
          ...dados,
          empresas: (dados.empresas || []).filter((e) => !rej.has(e.cnpj)),
          rede: (dados.rede || []).filter((r) => !rej.has(r.empresa_cnpj)),
        };
      }
      // 4) Guarda no cache e revela o resultado JÁ COMPLETO.
      setCache(`main:${d}`, { dados: final, aval: ia });
      revelar(d, final, ia);
    } catch (err) {
      setErro(err.message); toast(err.message, 'info');
    } finally {
      setCarregando(false);
    }
  }, [toast, revelar]);

  useEffect(() => {
    const p = new URLSearchParams(location.search).get('cnpj');
    if (p) pesquisar(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPesquisar = (d) => pesquisar(d);
  const removerHistorico = (documento) => setHistorico((prev) => {
    const n = prev.filter((h) => h.documento !== documento);
    localStorage.setItem(HIST_KEY, JSON.stringify(n)); return n;
  });
  const limparHistorico = () => { setHistorico([]); localStorage.removeItem(HIST_KEY); toast('Histórico limpo', 'ok'); };

  const novaConsulta = () => {
    setResultado(null); setAval(null); setTituloIA(null); setErro(null); setView('home');
    setTimeout(() => searchRef.current?.focus(), 60);
  };

  const docAtual = String(resultado?.grupo?.documento_origem || '').replace(/\D/g, '');
  const salvo = salvos.some((s) => s.documento === docAtual);
  const toggleSalvar = () => {
    if (!resultado) return;
    setSalvos((prev) => {
      let novo;
      if (prev.some((s) => s.documento === docAtual)) {
        novo = prev.filter((s) => s.documento !== docAtual); toast('Removido dos salvos', 'info');
      } else {
        novo = [{ documento: docAtual, nome: nomePesquisada(resultado), grupo: tituloIA || null, em: Date.now() }, ...prev].slice(0, 100);
        toast('Salvo com sucesso', 'ok');
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(novo));
      return novo;
    });
  };
  const removerSalvo = (documento) => setSalvos((prev) => {
    const n = prev.filter((s) => s.documento !== documento);
    localStorage.setItem(SAVE_KEY, JSON.stringify(n)); return n;
  });

  const compartilhar = () => {
    navigator.clipboard?.writeText(`${location.origin}${location.pathname}?cnpj=${docAtual}`);
    toast('Link da consulta copiado', 'ok');
  };
  const exportar = () => { setView('grupo'); setTimeout(() => window.print(), 120); };

  const tituloGrupo = tituloIA || nomePesquisada(resultado || {}) || 'Mapeamento';
  const temResultado = !!resultado && !carregando;
  const mostrarAcoes = temResultado && RESULT_VIEWS.includes(view);
  const mostrarTopbar = view !== 'home' && !carregando;
  const mbTitle = { home: 'BuscaGrupo', patrimonial: 'Pesquisa Patrimonial', salvos: 'CNPJs salvos', config: 'Configurações', perfil: 'Meu perfil' }[view] || tituloGrupo;

  return (
    <div className="app">
      <BackgroundDeco />
      <Sidebar
        historico={historico} onHistorico={onPesquisar}
        onRemover={removerHistorico} onLimpar={limparHistorico}
        view={view} onNav={navegar} salvosCount={salvos.length}
        logoOk={logoOk} setLogoOk={setLogoOk} open={drawer} tema={tema}
      />
      <div className={`drawer-backdrop${drawer ? ' show' : ''}`} onClick={() => setDrawer(false)} />

      <div className="shell">
        <div className="mobile-bar">
          <button className="mb-menu" onClick={() => setDrawer(true)} aria-label="Abrir menu"><Menu size={20} /></button>
          <span className="mb-title">{mbTitle}</span>
        </div>

        {mostrarTopbar && (
          <Topbar
            view={view} titulo={tituloGrupo} mostrarAcoes={mostrarAcoes} salvo={salvo}
            onNova={novaConsulta} onSalvar={toggleSalvar} onCompartilhar={compartilhar}
            onExport={exportar} onVerSalvos={() => setView('salvos')}
            onAtualizar={() => pesquisar(docAtual, { forcar: true })}
            onVerPerfil={() => setView('perfil')}
            user={auth?.nome || auth?.user} onLogout={onLogout}
          />
        )}

        {temResultado && RESULT_VIEWS.includes(view) && (
          <ResultTabs
            view={view}
            onSelect={navegar}
            contagens={{ empresas: resultado?.empresas?.length, rede: resultado?.rede?.length }}
          />
        )}

        <main className="main">
          {carregando && <ConsultaLoading />}

          {!carregando && view === 'home' && (
            <HomeView historico={historico} salvos={salvos} onPesquisar={onPesquisar} onNav={setView} inputRef={searchRef} />
          )}
          {!carregando && view === 'patrimonial' && <PatrimonialView onPesquisar={onPesquisar} />}
          {!carregando && view === 'salvos' && (
            <SavedView salvos={salvos} onAbrir={onPesquisar} onRemover={removerSalvo} onVoltar={novaConsulta} />
          )}
          {!carregando && view === 'config' && (
            <SettingsView tema={tema} setTema={setTema} role={auth?.role} user={auth?.user} />
          )}
          {!carregando && view === 'perfil' && (
            <ProfileView user={auth?.user} nome={auth?.nome} role={auth?.role} />
          )}

          {!carregando && RESULT_VIEWS.includes(view) && erro && (
            <div className="empty"><div>
              <div className="orb"><Search size={34} /></div>
              <h2>Não foi possível mapear</h2><p>{erro}</p>
            </div></div>
          )}
          {!carregando && RESULT_VIEWS.includes(view) && !erro && !resultado && (
            <div className="empty"><div>
              <div className="orb"><Sparkles size={36} /></div>
              <h2>Pesquise um grupo econômico</h2>
              <p>Volte à <strong>Página Inicial</strong> para informar um CNPJ, ou pressione <span className="kbd">Ctrl</span> + <span className="kbd">K</span>.</p>
            </div></div>
          )}
          {!carregando && RESULT_VIEWS.includes(view) && resultado && (
            <ResultView dados={resultado} view={view} aval={aval} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(() => getAuth());
  const [tema, setTemaState] = useState(() => localStorage.getItem('buscagrupo:tema') || 'light');
  const setTema = (t) => {
    setTemaState(t);
    localStorage.setItem('buscagrupo:tema', t);
    document.documentElement.setAttribute('data-theme', t);
  };
  useEffect(() => { document.documentElement.setAttribute('data-theme', tema); }, [tema]);

  return (
    <ToastProvider>
      {auth ? (
        <Workspace auth={auth} onLogout={() => { clearAuth(); setAuth(null); }} tema={tema} setTema={setTema} />
      ) : (
        <Login onSuccess={setAuth} tema={tema} setTema={setTema} />
      )}
    </ToastProvider>
  );
}
