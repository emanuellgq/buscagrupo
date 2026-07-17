// =============================================================================
// userStore — usuários com PAPÉIS (RBAC), persistidos em data/users.json.
//   operador   → só consulta
//   supervisor → consulta + auditoria
//   admin      → tudo, inclusive gerenciar usuários
// Na primeira execução, semeia a partir de APP_USERS (+ senhas trocadas do
// antigo auth-override.json). Depois, users.json é a fonte da verdade.
// =============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '../../data/users.json');
const OVERRIDE = path.resolve(__dirname, '../../data/auth-override.json');

export const ROLES = ['operador', 'supervisor', 'admin'];
export const NIVEL = { operador: 1, supervisor: 2, admin: 3 };
// Superusuário ABSOLUTO: só ele mexe nele mesmo, e o papel é sempre "admin".
const ROOT = String(process.env.ROOT_USER || 'admin').toLowerCase();

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

function semear() {
  let base = [];
  try { base = JSON.parse(process.env.APP_USERS || '[]'); } catch { /* ignore */ }
  let ov = {};
  try { ov = JSON.parse(fs.readFileSync(OVERRIDE, 'utf8')); } catch { /* ignore */ }
  return base.map((u) => ({
    user: String(u.user).toLowerCase(),
    nome: u.nome || u.user,
    senha: ov[u.user] || u.senha,       // aplica senha já trocada
    role: ROLES.includes(u.role) ? u.role : 'admin', // usuários do seed = admin
  }));
}

function ler() {
  try {
    const arr = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (Array.isArray(arr) && arr.length) return arr;
  } catch { /* arquivo não existe ainda */ }
  const seed = semear();
  gravar(seed);
  return seed;
}

function gravar(arr) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(arr, null, 2));
}

// ---- Consulta (uso interno de auth) ----
export const encontrar = (user) => ler().find((u) => u.user === String(user || '').toLowerCase()) || null;
export const senhaValida = (user, senha) => { const u = encontrar(user); return !!u && u.senha === senha; };
export const nomeDe = (user) => encontrar(user)?.nome || user;
export const roleDe = (user) => encontrar(user)?.role || 'operador';

export function trocarSenha(user, nova) {
  const arr = ler();
  const u = arr.find((x) => x.user === String(user).toLowerCase());
  if (!u) return false;
  u.senha = String(nova);
  gravar(arr);
  return true;
}

// ---- Gerenciamento (admin) ----
// Marca o superusuário raiz (root) para a UI travar seus controles.
export const listarUsuarios = () => ler().map(({ senha, ...u }) => ({ ...u, root: u.user === ROOT }));

export function criarUsuario({ user, senha, nome, role }) {
  const login = String(user || '').trim().toLowerCase();
  if (!login) throw erro('Informe o login do usuário.');
  if (!/^[a-z0-9._-]{3,}$/.test(login)) throw erro('Login inválido (min. 3 caracteres: letras, números, . _ -).');
  if (!senha || String(senha).length < 4) throw erro('Senha muito curta (mínimo 4 caracteres).');
  const papel = ROLES.includes(role) ? role : 'operador';
  const arr = ler();
  if (arr.some((u) => u.user === login)) throw erro('Já existe um usuário com esse login.', 409);
  arr.push({ user: login, nome: (nome || login).trim(), senha: String(senha), role: papel });
  gravar(arr);
  return { user: login, nome: (nome || login).trim(), role: papel };
}

export function editarUsuario(user, { nome, role, senha }, solicitante = null) {
  const login = String(user).toLowerCase();
  // Root: só ele mesmo pode se alterar (nem outro admin mexe).
  if (login === ROOT && String(solicitante || '').toLowerCase() !== ROOT) {
    throw erro('O usuário administrador principal só pode ser alterado por ele mesmo.', 403);
  }
  const arr = ler();
  const u = arr.find((x) => x.user === login);
  if (!u) throw erro('Usuário não encontrado.', 404);
  if (nome != null && String(nome).trim()) u.nome = String(nome).trim();
  if (role != null && ROLES.includes(role) && role !== u.role) {
    if (login === ROOT) throw erro('O papel do administrador principal é sempre "admin".');
    if (solicitante && login === String(solicitante).toLowerCase()) {
      throw erro('Você não pode alterar o próprio papel.');
    }
    if (u.role === 'admin' && arr.filter((x) => x.role === 'admin').length <= 1) {
      throw erro('Não é possível rebaixar o último administrador.');
    }
    u.role = role;
  }
  if (senha) {
    if (String(senha).length < 4) throw erro('Senha muito curta (mínimo 4 caracteres).');
    u.senha = String(senha);
  }
  gravar(arr);
  const { senha: _s, ...rest } = u;
  return rest;
}

export function excluirUsuario(user, solicitante) {
  const login = String(user).toLowerCase();
  if (login === ROOT) throw erro('O usuário administrador principal não pode ser excluído.', 403);
  if (login === String(solicitante).toLowerCase()) throw erro('Você não pode excluir a própria conta.');
  const arr = ler();
  const u = arr.find((x) => x.user === login);
  if (!u) throw erro('Usuário não encontrado.', 404);
  if (u.role === 'admin' && arr.filter((x) => x.role === 'admin').length <= 1) {
    throw erro('Não é possível excluir o último administrador.');
  }
  gravar(arr.filter((x) => x.user !== login));
  return true;
}
