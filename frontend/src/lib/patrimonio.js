// Classificação heurística de "bem" (participação societária) pela razão social,
// para a Pesquisa Patrimonial: aponta a NATUREZA provável do ativo — indício de
// imóveis (imobiliárias/incorporadoras), terras (rurais), holdings patrimoniais, etc.
const RX = {
  imovel: /IMOBILIARI|IMOVEIS|INCORPORA|CONSTRUTOR|ADMINISTRACAO DE BENS|ADM\.? DE BENS|EMPREENDIMENTOS IMOBILI|\bSPE\b|LOTEAMENTO|SHOPPING/i,
  rural: /AGROPECU|AGRICOL|\bAGRO\b|FAZEND|\bRURAL\b|PECUARI|CAFEEIR|CANAVIEIR|FLOREST|\bTERRAS\b/i,
  financeira: /SECURITIZAD|FOMENTO MERCANTIL|FACTORING|\bFIDC\b|\bFUNDO\b|GESTAO DE RECURSOS|ASSET/i,
  holding: /PARTICIPAC|\bPART\.?\b|HOLDING|EMPREENDIMENTOS|ADMINISTRACAO E PARTICIPAC|ADM\.? E PART/i,
};

export const CATEGORIAS = {
  imovel: { rotulo: 'Imóveis', bem: 'Imóveis (indício)' },
  rural: { rotulo: 'Rural', bem: 'Terras / imóveis rurais (indício)' },
  financeira: { rotulo: 'Financeiro', bem: 'Ativos financeiros (indício)' },
  holding: { rotulo: 'Holding', bem: 'Holding patrimonial' },
  operacional: { rotulo: 'Operacional', bem: 'Participação operacional' },
};

/** Classifica uma empresa/participação numa categoria de bem. */
export function classificarBem(razao = '') {
  const r = String(razao || '').toUpperCase();
  if (RX.imovel.test(r)) return 'imovel';
  if (RX.rural.test(r)) return 'rural';
  if (RX.financeira.test(r)) return 'financeira';
  if (RX.holding.test(r)) return 'holding';
  return 'operacional';
}

/**
 * Resumo dos tipos de bem INDICADOS pelo portfólio de participações.
 * @returns {{cat:string, rotulo:string, bem:string, qtd:number}[]} ordenado por relevância
 */
export function tiposDeBem(empresas = []) {
  const cont = {};
  for (const e of empresas) {
    const c = classificarBem(e.razao_social);
    cont[c] = (cont[c] || 0) + 1;
  }
  const ordem = ['imovel', 'rural', 'financeira', 'holding', 'operacional'];
  return ordem
    .filter((c) => cont[c])
    .map((c) => ({ cat: c, ...CATEGORIAS[c], qtd: cont[c] }));
}
