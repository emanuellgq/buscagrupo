// =============================================================================
// CnpjMaeService — ALGORITMO DE INFERÊNCIA DO "CNPJ MÃE".
//
// Não existe um campo oficial "controladora". Inferimos a holding/matriz do
// grupo por um SCORE PONDERADO sobre sinais independentes. A empresa de maior
// score recebe a flag is_cnpj_mae.
//
// Sinais (pesos configuráveis em PESOS):
//   1. cnaeHolding   — CNAE de holding não-financeira (64.6x) → sinal forte.
//   2. capital       — maior capital social (normalizado 0..1).
//   3. antiguidade   — empresa mais antiga (data_abertura mais baixa).
//   4. centralidade  — grau de saída no grafo: de quantos OUTROS membros do
//                      grupo esta empresa é sócia (holding controla várias).
//   5. matriz        — desempate: ser matriz (estab. 0001) soma um pouco.
// =============================================================================
import { query } from '../config/db.js';

// CNAEs de holdings (não-financeiras). A base usa o código só com dígitos.
const CNAES_HOLDING = new Set(['6462000', '6463800', '6461100']);

const PESOS = {
  cnaeHolding: 0.35,
  capital: 0.25,
  antiguidade: 0.15,
  centralidade: 0.20,
  matriz: 0.05,
};

/**
 * Calcula o score de cada empresa do grupo e devolve a controladora.
 * @param {number} grupoId
 * @returns {Promise<{cnpjMae: string|null, scores: Record<string, number>}>}
 */
export async function inferirCnpjMae(grupoId, raizCnpj = null) {
  const empresas = await query(
    `SELECT cnpj, capital_social, data_abertura, cnae_principal, is_matriz
       FROM empresa WHERE grupo_id = $1`,
    [grupoId]
  );
  if (empresas.length === 0) return { cnpjMae: null, scores: {} };

  // --- Grau de saída (centralidade): quantos membros do grupo cada empresa
  // controla, isto é, em quantas OUTRAS empresas do grupo ela aparece como sócia.
  const centralidadeRows = await query(
    `SELECT s.documento AS cnpj, COUNT(DISTINCT p.empresa_cnpj) AS grau
       FROM socio s
       JOIN participacao p ON p.socio_id = s.id
       JOIN empresa e      ON e.cnpj = p.empresa_cnpj
      WHERE e.grupo_id = $1 AND s.tipo_pessoa = 'PJ'
      GROUP BY s.documento`,
    [grupoId]
  );
  const grauPorCnpj = new Map(centralidadeRows.map((r) => [r.cnpj, Number(r.grau)]));

  // --- Normalizadores (min-max) para capital, antiguidade e centralidade.
  const capitais = empresas.map((e) => Number(e.capital_social) || 0);
  const maxCapital = Math.max(...capitais, 1);

  const datas = empresas
    .map((e) => (e.data_abertura ? new Date(e.data_abertura).getTime() : null))
    .filter((d) => d != null);
  const minData = datas.length ? Math.min(...datas) : null;
  const maxData = datas.length ? Math.max(...datas) : null;
  const spanData = maxData && minData && maxData > minData ? maxData - minData : 1;

  const maxGrau = Math.max(1, ...grauPorCnpj.values());
  // Há alguma empresa com POSSE REAL (é sócia PJ de outra do grupo)? Se sim, uma
  // empresa alcançada só por PONTE DE PESSOA (grau 0) NÃO pode ser a holding —
  // é o que evita eleger "Rumo/Raízen" como controladora de GPA/Ipiranga.
  const temAlgumCentral = grauPorCnpj.size > 0;

  const scores = {};
  let melhor = { cnpj: null, score: -1 };

  for (const e of empresas) {
    // 1. CNAE de holding (binário 0/1).
    const cnae = String(e.cnae_principal ?? '').replace(/\D/g, '');
    const sCnae = CNAES_HOLDING.has(cnae) ? 1 : 0;

    // 2. Capital social normalizado.
    const sCapital = (Number(e.capital_social) || 0) / maxCapital;

    // 3. Antiguidade: 1 = mais antiga, 0 = mais nova.
    let sAntig = 0;
    if (e.data_abertura && minData != null) {
      const t = new Date(e.data_abertura).getTime();
      sAntig = 1 - (t - minData) / spanData;
    }

    // 4. Centralidade normalizada.
    const sCentral = (grauPorCnpj.get(e.cnpj) ?? 0) / maxGrau;

    // 5. Matriz.
    const sMatriz = e.is_matriz ? 1 : 0;

    const score =
      PESOS.cnaeHolding * sCnae +
      PESOS.capital * sCapital +
      PESOS.antiguidade * sAntig +
      PESOS.centralidade * sCentral +
      PESOS.matriz * sMatriz;

    scores[e.cnpj] = Number(score.toFixed(4));
    // Elegível a holding: tem posse real (grau>0), OU é a própria empresa
    // pesquisada (raiz, sempre protegida), OU o grupo inteiro não tem posse (fallback).
    const grauE = grauPorCnpj.get(e.cnpj) ?? 0;
    const elegivelMae = !temAlgumCentral || grauE > 0 || e.cnpj === raizCnpj;
    if (elegivelMae && score > melhor.score) melhor = { cnpj: e.cnpj, score };
  }

  return { cnpjMae: melhor.cnpj, scores };
}
