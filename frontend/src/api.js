// Camada fina de acesso à API do back-end.
// Em dev usa o proxy do Vite (/api → localhost:3001). Em produção, defina
// VITE_API_URL com a URL pública da API (ex.: https://api.seuapp.com/api).
import { getAuth, clearAuth } from './lib/auth.js';

const BASE = import.meta.env.VITE_API_URL || '/api';

/** Requisição autenticada. Injeta o Bearer token e, em 401, derruba a sessão. */
export async function req(path, { method = 'GET', body } = {}) {
  const auth = getAuth();
  const resp = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (resp.status === 401) {
    clearAuth();
    // Recarrega para cair na tela de login (sessão expirada / token inválido).
    setTimeout(() => window.location.reload(), 50);
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  return resp;
}

export async function buscarGrupo(documento) {
  const resp = await req('/grupo/buscar', { method: 'POST', body: { documento } });
  if (!resp.ok) {
    const { erro } = await resp.json().catch(() => ({}));
    throw new Error(erro || `Erro ${resp.status}`);
  }
  return resp.json();
}

/** Avaliação do grupo por IA (situação + nome oficial + confiança + evidências). */
export async function avaliarGrupo(grupoId, dados) {
  const resp = await req(`/grupo/${grupoId}/nome`, { method: 'POST', body: { dados } });
  if (!resp.ok) return null; // sem chave / erro
  return (await resp.json()).avaliacao;
}

/** Análise estruturada (JSON) por IA para renderização rica. */
export async function analisarGrupo(grupoId, dados) {
  const resp = await req(`/grupo/${grupoId}/analise`, { method: 'POST', body: { dados } });
  if (resp.status === 503) return null; // sem chave
  if (!resp.ok) {
    const { erro } = await resp.json().catch(() => ({}));
    throw new Error(erro || `Erro ${resp.status}`);
  }
  return (await resp.json()).analise;
}

/** Enriquece dados cadastrais (CNAE/UF/município/situação/data) de CNPJs via API. */
export async function enriquecerGrupo(grupoId, cnpjs) {
  const resp = await req(`/grupo/${grupoId}/enriquecer`, { method: 'POST', body: { cnpjs } });
  if (!resp.ok) return {};
  return (await resp.json()).enriquecidas || {};
}

/** Filtra falsos positivos na teia através da IA. Devolve array de CNPJs rejeitados. */
export async function filtrarFalsosPositivosIA(grupoId, dados) {
  const resp = await req(`/grupo/${grupoId}/filtrar-ia`, { method: 'POST', body: { dados } });
  if (!resp.ok) return [];
  return (await resp.json()).rejeitados || [];
}

/** Resolve o grupo em UMA passada: nome/confiança (web) + falsos positivos. */
export async function resolverGrupoIA(grupoId, dados) {
  const resp = await req(`/grupo/${grupoId}/resolver`, { method: 'POST', body: { dados } });
  if (!resp.ok) return null; // sem chave / erro → segue sem IA
  return (await resp.json()).ia;
}

/** Análise PATRIMONIAL do alvo (bens indicados, sinais de blindagem/inadimplência). */
export async function analisePatrimonialIA(grupoId, dados) {
  const resp = await req(`/grupo/${grupoId}/patrimonial`, { method: 'POST', body: { dados } });
  if (resp.status === 503) return null; // sem chave
  if (!resp.ok) {
    const { erro } = await resp.json().catch(() => ({}));
    throw new Error(erro || `Erro ${resp.status}`);
  }
  return (await resp.json()).analise;
}

/** Metadados públicos (data do snapshot da base, disclaimer). */
export async function getMeta() {
  try { const r = await req('/meta'); return r.ok ? await r.json() : {}; } catch { return {}; }
}

/** Registro de auditoria (últimas consultas: usuário, CNPJ, data). */
export async function getAuditoria() {
  try { const r = await req('/auditoria'); return r.ok ? (await r.json()).registros || [] : []; } catch { return []; }
}

// ---- Gerenciamento de usuários (admin) ----
const jsonOrThrow = async (r) => {
  if (!r.ok) { const { erro } = await r.json().catch(() => ({})); throw new Error(erro || `Erro ${r.status}`); }
  return r.json();
};
export async function listarUsuarios() {
  try { const r = await req('/usuarios'); return r.ok ? (await r.json()).usuarios || [] : []; } catch { return []; }
}
export async function criarUsuario(body) {
  return (await jsonOrThrow(await req('/usuarios', { method: 'POST', body }))).usuario;
}
export async function editarUsuario(user, body) {
  return (await jsonOrThrow(await req(`/usuarios/${encodeURIComponent(user)}`, { method: 'PUT', body }))).usuario;
}
export async function excluirUsuario(user) {
  await jsonOrThrow(await req(`/usuarios/${encodeURIComponent(user)}`, { method: 'DELETE' }));
  return true;
}

/** Pede à IA uma explicação/resposta sobre o grupo já mapeado. */
export async function explicarGrupo(grupoId, pergunta) {
  const resp = await req(`/grupo/${grupoId}/explicar`, { method: 'POST', body: { pergunta } });
  if (!resp.ok) {
    const { erro } = await resp.json().catch(() => ({}));
    throw new Error(erro || `Erro ${resp.status}`);
  }
  return (await resp.json()).resposta;
}
