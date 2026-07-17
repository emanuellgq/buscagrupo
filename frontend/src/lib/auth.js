// Autenticação simples (gate de login). Guarda o usuário/token no localStorage.
const KEY = 'buscagrupo:auth';

export function getAuth() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function setAuth(auth) {
  localStorage.setItem(KEY, JSON.stringify(auth));
}
export function clearAuth() {
  localStorage.removeItem(KEY);
}
