// =============================================================================
// Bootstrap do servidor Express.
// Em Azure App Service basta `npm start`; em Azure Functions, adapte as rotas
// para HTTP triggers reaproveitando os services.
// =============================================================================
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import crypto from 'node:crypto';
import grupoRoutes from './routes/grupo.routes.js';
import { criarRateLimit, userKey, clientIp } from './utils/rateLimit.js';
import { query } from './config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Coluna de auditoria `busca_log.usuario` é criada manualmente como superusuário
// (as tabelas app pertencem a `postgres`, então o app não tem ALTER):
//   psql -U postgres -d busca_grupo -c "ALTER TABLE busca_log ADD COLUMN IF NOT EXISTS usuario text;"

const app = express();
// Atrás do Cloudflare Tunnel: confia no proxy para obter o IP real quando preciso.
app.set('trust proxy', true);
app.use(cors());
// Limite generoso: grupos grandes (dezenas de empresas + centenas de vínculos)
// são enviados no corpo para as rotas de IA.
app.use(express.json({ limit: '8mb' }));

// Healthcheck (usado por probes / túnel).
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

// ---- Autenticação + RBAC (usuários/papéis em data/users.json via userStore) ----
import {
  senhaValida, nomeDe, roleDe, trocarSenha,
  listarUsuarios, criarUsuario, editarUsuario, excluirUsuario, NIVEL,
} from './services/userStore.js';

// ---- Token HMAC assinado (sem dependências). Payload.assinatura em base64url ----
// Segredo: AUTH_SECRET do .env; se ausente, deriva de APP_USERS (estável entre reinícios).
const AUTH_SECRET = process.env.AUTH_SECRET
  || crypto.createHash('sha256').update(process.env.APP_USERS || 'buscagrupo-fallback').digest('hex');
const TOKEN_TTL_MS = Number(process.env.AUTH_TTL_HORAS || 12) * 60 * 60 * 1000;

const assinarToken = (user, role) => {
  const payload = Buffer.from(JSON.stringify({ u: user, r: role, exp: Date.now() + TOKEN_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
};

const verificarToken = (token) => {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const esperado = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig); const b = Buffer.from(esperado);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const { u, r, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!u || !exp || Date.now() > exp) return null;
    return { user: u, role: r || 'operador' };
  } catch { return null; }
};

// Middleware: exige Authorization: Bearer <token> válido.
const exigirAuth = (req, res, next) => {
  const h = req.headers.authorization || '';
  const auth = verificarToken(h.startsWith('Bearer ') ? h.slice(7) : null);
  if (!auth) return res.status(401).json({ erro: 'Sessão expirada. Faça login novamente.', code: 'NAO_AUTENTICADO' });
  req.auth = auth;
  next();
};

// Middleware: exige papel mínimo. Relê o papel ATUAL do store (mudanças valem já).
const exigirRole = (min) => (req, res, next) => {
  const role = roleDe(req.auth?.user);
  req.auth.role = role;
  if ((NIVEL[role] || 0) >= (NIVEL[min] || 99)) return next();
  return res.status(403).json({ erro: 'Você não tem permissão para esta ação.', code: 'SEM_PERMISSAO' });
};

// ---- Rate limiters (janela fixa, em memória) --------------------------------
// Login: por IP, contém brute force sem travar o uso legítimo.
const loginLimiter = criarRateLimit({
  janelaMs: 5 * 60_000, max: Number(process.env.RL_LOGIN || 12), chave: clientIp,
  mensagem: 'Muitas tentativas de login. Aguarde alguns minutos e tente de novo.',
});
// Troca de senha: por usuário, evita marteladas.
const senhaLimiter = criarRateLimit({
  janelaMs: 10 * 60_000, max: Number(process.env.RL_SENHA || 8), chave: userKey,
  mensagem: 'Muitas trocas de senha seguidas. Aguarde um pouco.',
});
// Rotas de dados: teto amplo por usuário (uma busca dispara ~3-4 chamadas).
const grupoLimiter = criarRateLimit({
  janelaMs: 60_000, max: Number(process.env.RL_GRUPO || 120), chave: userKey,
});
// Busca (pesada: BFS no banco + IA): teto mais rígido por usuário.
const buscarLimiter = criarRateLimit({
  janelaMs: 60_000, max: Number(process.env.RL_BUSCAR || 20), chave: userKey,
  mensagem: 'Muitas buscas em pouco tempo. Aguarde um instante antes de pesquisar de novo.',
});

app.post('/api/login', loginLimiter, (req, res) => {
  const { user, senha } = req.body || {};
  const login = String(user || '').toLowerCase();
  if (!login || !senhaValida(login, senha)) return res.status(401).json({ erro: 'Usuário ou senha inválidos.' });
  const role = roleDe(login);
  return res.json({ user: login, nome: nomeDe(login), role, token: assinarToken(login, role) });
});

// Protegida: usa SEMPRE o usuário do token (não dá para trocar a senha de outro).
app.post('/api/change-password', exigirAuth, senhaLimiter, (req, res) => {
  const user = req.auth.user;
  const { atual, nova } = req.body || {};
  if (!senhaValida(user, atual)) return res.status(401).json({ erro: 'Senha atual incorreta.' });
  if (!nova || String(nova).length < 4) return res.status(400).json({ erro: 'Nova senha muito curta.' });
  trocarSenha(user, String(nova));
  return res.json({ ok: true });
});

// ---- Metadados públicos (data do snapshot da base, etc.) ----
app.get('/api/meta', (_req, res) => res.json({
  receita_data: process.env.RECEITA_DATA || null,
  disclaimer: 'Ferramenta de pesquisa e apoio à decisão. Informações de fontes públicas e IA — devem ser conferidas; não constituem certidão nem parecer jurídico.',
}));

// ---- Auditoria (LGPD): quem consultou o quê e quando. Supervisor+ ----
app.get('/api/auditoria', exigirAuth, exigirRole('supervisor'), async (req, res) => {
  try {
    const rows = await query(
      `SELECT documento_origem, usuario, status, iniciado_em
         FROM busca_log ORDER BY iniciado_em DESC NULLS LAST, id DESC LIMIT 100`
    );
    return res.json({ registros: rows });
  } catch (err) {
    console.error('[auditoria]', err);
    return res.status(500).json({ erro: 'Falha ao carregar a auditoria.' });
  }
});

// ---- Gerenciamento de usuários (somente ADMIN) ----
app.get('/api/usuarios', exigirAuth, exigirRole('admin'), (_req, res) => {
  res.json({ usuarios: listarUsuarios() });
});
app.post('/api/usuarios', exigirAuth, exigirRole('admin'), (req, res) => {
  try {
    const { user, senha, nome, role } = req.body || {};
    return res.status(201).json({ usuario: criarUsuario({ user, senha, nome, role }) });
  } catch (err) {
    return res.status(err.status || 500).json({ erro: err.message });
  }
});
app.put('/api/usuarios/:user', exigirAuth, exigirRole('admin'), (req, res) => {
  try {
    const { nome, role, senha } = req.body || {};
    return res.json({ usuario: editarUsuario(req.params.user, { nome, role, senha }, req.auth.user) });
  } catch (err) {
    return res.status(err.status || 500).json({ erro: err.message });
  }
});
app.delete('/api/usuarios/:user', exigirAuth, exigirRole('admin'), (req, res) => {
  try {
    excluirUsuario(req.params.user, req.auth.user);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(err.status || 500).json({ erro: err.message });
  }
});

// Todas as rotas de dados exigem token + respeitam o teto por usuário.
app.use('/api/grupo', exigirAuth, grupoLimiter);   // autentica (req.auth) + cap geral
app.post('/api/grupo/buscar', buscarLimiter);       // cap extra na busca pesada
app.use('/api/grupo', grupoRoutes);                 // handlers

// ---- Serve o front-end construído (frontend/dist) na MESMA origem ----
// Assim um único link público (via túnel) serve o app + a API. Só ativa se o
// build existir (não atrapalha o modo dev com Vite separado).
const DIST = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(DIST)) {
  // Assets com hash no nome (JS/CSS/fontes) são imutáveis → cache longo.
  // Já o index.html NUNCA é cacheado, senão o navegador serve uma versão
  // antiga apontando pra um bundle velho (causa do "ainda aparece o antigo").
  app.use(express.static(DIST, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      else res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  // SPA fallback: qualquer rota não-API devolve o index.html (sempre fresco).
  app.get(/^(?!\/api|\/health).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(DIST, 'index.html'));
  });
  console.log('Front-end estático habilitado a partir de frontend/dist');
}

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log(`BuscaGrupo ouvindo em http://localhost:${PORT}`);
});
