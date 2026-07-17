// =============================================================================
// inferirNomeGrupo — heurística para sugerir o NOME do conglomerado.
//
// A base da Receita não guarda o nome de marca do grupo ("Grupo Edson Queiroz").
// Inferimos pelo SOBRENOME da família controladora — os tokens que mais se
// repetem entre os SÓCIOS PESSOA FÍSICA do grupo. Ex.: vários "... DIAS BRANCO"
// → "Grupo Dias Branco"; vários "... QUEIROZ" → "Grupo Queiroz".
//
// É uma SUGESTÃO (rotulada como tal na UI). A IA pode refinar para o nome
// canônico de mercado quando a chave estiver configurada.
// =============================================================================

// Conectivos e tokens sem valor de sobrenome.
const STOP = new Set([
  'DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'DI', 'DEL', 'VON', 'VAN',
  'JUNIOR', 'JR', 'FILHO', 'NETO', 'SOBRINHO', 'JÚNIOR',
]);

// Nomes próprios e sobrenomes ULTRA-comuns: péssimos para nomear um grupo
// (geram "Grupo Carlos Silva"). Evitados — a menos que não reste alternativa.
const COMUNS = new Set([
  // sobrenomes mais comuns do Brasil
  'SILVA', 'SANTOS', 'SOUZA', 'SOUSA', 'OLIVEIRA', 'PEREIRA', 'LIMA', 'FERREIRA',
  'COSTA', 'GOMES', 'ALVES', 'RIBEIRO', 'MARTINS', 'CARVALHO', 'ALMEIDA', 'LOPES',
  'SOARES', 'FERNANDES', 'VIEIRA', 'BARBOSA', 'ROCHA', 'NASCIMENTO', 'MOREIRA',
  'NUNES', 'MENDES', 'FREITAS', 'CARDOSO', 'ARAUJO', 'CASTRO', 'CAMPOS', 'CRUZ',
  // primeiros nomes mais comuns
  'JOSE', 'MARIA', 'ANTONIO', 'ANTONIA', 'JOAO', 'ANA', 'FRANCISCO', 'CARLOS',
  'PAULO', 'PEDRO', 'LUCAS', 'LUIZ', 'LUIS', 'MARCOS', 'GABRIEL', 'RAFAEL',
  'FERNANDO', 'RODRIGO', 'EDUARDO', 'FELIPE', 'BRUNO', 'ROBERTO', 'RICARDO',
  'DANIEL', 'MARCELO', 'ANDRE', 'FABIO', 'SERGIO', 'JORGE', 'MARCIO', 'ALEXANDRE',
  'LEONARDO', 'GUSTAVO', 'VITOR', 'VICTOR', 'MATEUS', 'MATHEUS', 'GUILHERME',
]);

function titleCase(s) {
  return s
    .toLowerCase()
    .replace(/(^|\s)([a-zà-ú])/g, (_, sep, c) => sep + c.toUpperCase());
}

/**
 * @param {object[]} rede  Linhas de vw_rede_societaria (tem socio_nome, socio_tipo).
 * @returns {string|null}  Ex.: "Grupo Dias Branco" — ou null se não der pra inferir.
 */
export function inferirNomeGrupo(rede = []) {
  // Nomes distintos de sócios PF (evita peso duplicado de quem está em N empresas).
  const nomesPF = [
    ...new Set(
      rede
        .filter((r) => r.socio_tipo === 'PF' && r.socio_nome)
        .map((r) => r.socio_nome.trim().toUpperCase())
    ),
  ];
  if (nomesPF.length < 2) return null; // pouca evidência

  // Conta em quantas PESSOAS distintas cada token aparece, guardando a posição
  // média (para reconstruir a ordem natural do sobrenome composto).
  const freq = new Map(); // token -> { pessoas:Set, somaPos, ocorr }
  for (const nome of nomesPF) {
    const tokens = nome.split(/\s+/).filter((t) => t.length > 2 && !STOP.has(t));
    tokens.forEach((t, i) => {
      if (!freq.has(t)) freq.set(t, { pessoas: 0, somaPos: 0, ocorr: 0 });
      const f = freq.get(t);
      f.pessoas += 1;
      f.somaPos += i / Math.max(1, tokens.length - 1); // posição relativa 0..1
      f.ocorr += 1;
    });
  }

  // Tokens compartilhados por >= 2 pessoas (marca de família).
  const base = [...freq.entries()].filter(([, f]) => f.pessoas >= 2);
  // Prioriza tokens distintivos (fora da lista de comuns); só usa comuns se
  // não sobrar mais nada.
  const distintivos = base.filter(([t]) => !COMUNS.has(t));
  const candidatos = (distintivos.length ? distintivos : base)
    .sort((a, b) => b[1].pessoas - a[1].pessoas);

  if (candidatos.length === 0) return null;

  // Pega até 2 tokens mais recorrentes e os ordena pela posição média
  // (sobrenome composto costuma vir no fim: "Dias Branco").
  const top = candidatos
    .slice(0, 2)
    .sort((a, b) => a[1].somaPos / a[1].ocorr - b[1].somaPos / b[1].ocorr)
    .map(([t]) => t);

  return `Grupo ${titleCase(top.join(' '))}`;
}
