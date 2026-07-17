// Cache de resultados por CNPJ (localStorage) — evita refazer a mesma pesquisa
// (e re-gastar token da IA) ao revisitar do histórico/salvos. Guarda:
//   main:<doc>        → { dados, aval }  (teia + identificação do grupo)
//   analise:<doc>     → análise completa por IA
//   patrimonial:<doc> → análise patrimonial por IA
const KEY = 'buscagrupo:cache';
const TTL = 30 * 24 * 3600 * 1000; // 30 dias
const MAX = 60;                    // máx. de entradas (LRU por timestamp)

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

const persist = (obj) => {
  const entries = Object.entries(obj)
    .sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0))
    .slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Estourou a quota → mantém só os 20 mais recentes.
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries.slice(0, 20)))); } catch { /* ignore */ }
  }
};

export function getCache(key) {
  const e = load()[key];
  if (!e || Date.now() - (e.ts || 0) > TTL) return null;
  return e.v;
}

export function setCache(key, v) {
  const c = load();
  c[key] = { v, ts: Date.now() };
  persist(c);
}

export function delCache(...keys) {
  const c = load();
  let mudou = false;
  for (const k of keys) if (c[k]) { delete c[k]; mudou = true; }
  if (mudou) persist(c);
}
