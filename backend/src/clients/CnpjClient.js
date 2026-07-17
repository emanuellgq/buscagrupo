// =============================================================================
// CnpjClient — camada de integração com as APIs externas de QSA.
//
// Responsabilidades:
//   1. Normalizar a resposta de provedores diferentes para UM formato interno.
//   2. Respeitar o rate limit de cada provedor (RateLimiter por provedor).
//   3. Retry com backoff exponencial em falhas transitórias (429, 5xx, timeout).
//   4. Failover: se o provedor primário falha, tenta o próximo da lista.
//   5. Cache em memória por documento (evita reconsultar o mesmo CNPJ na teia).
//
// Formato interno normalizado (o resto do sistema só conhece este shape):
//   {
//     cnpj, razaoSocial, nomeFantasia, capitalSocial, dataAbertura,
//     naturezaJuridica, cnaePrincipal, cnaeDescricao, porte, situacao,
//     uf, municipio, fonte,
//     qsa: [{ documento, nome, qualificacao, qualificacaoCodigo, dataEntrada, faixaEtaria }]
//   }
// =============================================================================
import RateLimiter from '../utils/RateLimiter.js';
import { soDigitos } from '../utils/documento.js';

const RPM = Number(process.env.RATE_LIMIT_RPM || 3);
const MAX_TENTATIVAS = 4;

// Várias APIs públicas (ex.: BrasilAPI) respondem 403 a requisições sem
// User-Agent. Enviamos um UA padrão em TODAS as chamadas.
const USER_AGENT = process.env.HTTP_USER_AGENT || 'BuscaGrupo/1.0 (+https://github.com)';

// Um limitador por provedor: cada API tem sua própria janela de rate limit.
const limitadores = new Map();
function limitadorDe(provider) {
  if (!limitadores.has(provider)) limitadores.set(provider, new RateLimiter(RPM));
  return limitadores.get(provider);
}

// Cache simples em processo (em produção: Redis / Azure Cache for Redis).
const cache = new Map();

// ----------------------------------------------------------------------------
// Adaptadores por provedor: cada um sabe montar a URL e mapear a resposta.
// ----------------------------------------------------------------------------
const PROVIDERS = {
  // BrasilAPI — fonte primária recomendada (estável, sem chave).
  brasilapi: {
    url: (cnpj) => `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
    headers: () => ({}),
    map: (d) => ({
      cnpj: soDigitos(d.cnpj),
      razaoSocial: d.razao_social ?? null,
      nomeFantasia: d.nome_fantasia ?? null,
      capitalSocial: Number(d.capital_social ?? 0),
      dataAbertura: d.data_inicio_atividade ?? null,
      naturezaJuridica: d.natureza_juridica ?? null,
      cnaePrincipal: d.cnae_fiscal != null ? String(d.cnae_fiscal) : null,
      cnaeDescricao: d.cnae_fiscal_descricao ?? null,
      porte: d.porte ?? null,
      situacao: d.descricao_situacao_cadastral ?? null,
      uf: d.uf ?? null,
      municipio: d.municipio ?? null,
      fonte: 'brasilapi',
      qsa: (d.qsa ?? []).map((s) => ({
        documento: soDigitos(s.cnpj_cpf_do_socio ?? ''),
        nome: s.nome_socio ?? null,
        qualificacao: s.qualificacao_socio ?? null,
        qualificacaoCodigo: s.codigo_qualificacao_socio != null
          ? String(s.codigo_qualificacao_socio) : null,
        dataEntrada: s.data_entrada_sociedade ?? null,
        faixaEtaria: s.faixa_etaria ?? null,
      })),
    }),
  },

  // CNPJ.ws — fonte rica; free tier 3 req/min. Token libera volume.
  cnpjws: {
    url: (cnpj) => `https://publica.cnpj.ws/cnpj/${cnpj}`,
    headers: () =>
      process.env.CNPJWS_TOKEN ? { 'x-api-token': process.env.CNPJWS_TOKEN } : {},
    map: (d) => {
      const est = d.estabelecimento ?? {};
      return {
        cnpj: soDigitos(est.cnpj ?? ''),
        razaoSocial: d.razao_social ?? null,
        nomeFantasia: est.nome_fantasia ?? null,
        capitalSocial: Number(d.capital_social ?? 0),
        dataAbertura: est.data_inicio_atividade ?? null,
        naturezaJuridica: d.natureza_juridica?.descricao ?? null,
        cnaePrincipal: est.atividade_principal?.id ?? null,
        cnaeDescricao: est.atividade_principal?.descricao ?? null,
        porte: d.porte?.descricao ?? null,
        situacao: est.situacao_cadastral ?? null,
        uf: est.estado?.sigla ?? null,
        municipio: est.cidade?.nome ?? null,
        fonte: 'cnpjws',
        qsa: (d.socios ?? []).map((s) => ({
          documento: soDigitos(s.cpf_cnpj_socio ?? ''),
          nome: s.nome ?? null,
          qualificacao: s.qualificacao_socio?.descricao ?? null,
          qualificacaoCodigo: s.qualificacao_socio?.id ?? null,
          dataEntrada: s.data_entrada ?? null,
          faixaEtaria: s.faixa_etaria ?? null,
        })),
      };
    },
  },

  // ReceitaWS — apenas fallback (instável sob carga).
  receitaws: {
    url: (cnpj) => `https://receitaws.com.br/v1/cnpj/${cnpj}`,
    headers: () => ({}),
    map: (d) => ({
      cnpj: soDigitos(d.cnpj ?? ''),
      razaoSocial: d.nome ?? null,
      nomeFantasia: d.fantasia ?? null,
      capitalSocial: Number(String(d.capital_social ?? '0').replace(/\D/g, '')) / 100,
      dataAbertura: d.abertura ? toIso(d.abertura) : null,
      naturezaJuridica: d.natureza_juridica ?? null,
      cnaePrincipal: d.atividade_principal?.[0]?.code?.replace(/\D/g, '') ?? null,
      cnaeDescricao: d.atividade_principal?.[0]?.text ?? null,
      porte: d.porte ?? null,
      situacao: d.situacao ?? null,
      uf: d.uf ?? null,
      municipio: d.municipio ?? null,
      fonte: 'receitaws',
      qsa: (d.qsa ?? []).map((s) => ({
        documento: '', // ReceitaWS não expõe o documento do sócio
        nome: s.nome ?? null,
        qualificacao: s.qual ?? null,
        qualificacaoCodigo: null,
        dataEntrada: null,
        faixaEtaria: null,
      })),
    }),
  },
};

/** Converte "dd/mm/aaaa" -> "aaaa-mm-dd". */
function toIso(br) {
  const [d, m, y] = br.split('/');
  return y && m && d ? `${y}-${m}-${d}` : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Erros transitórios que valem retry. */
function ehTransitorio(status) {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

/**
 * Consulta um CNPJ tentando cada provedor configurado, com rate limit + retry.
 * @param {string} cnpjRaw  CNPJ em qualquer formato.
 * @returns {Promise<object|null>}  Empresa normalizada ou null se não encontrada.
 */
export async function consultarCnpj(cnpjRaw) {
  const cnpj = soDigitos(cnpjRaw);
  if (cnpj.length !== 14) return null;

  // Cache hit: evita reconsultar nós já vistos na teia.
  if (cache.has(cnpj)) return cache.get(cnpj);

  const ordem = (process.env.CNPJ_PROVIDERS || 'brasilapi,cnpjws')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => PROVIDERS[p]);

  let ultimoErro = null;

  for (const nome of ordem) {
    const provider = PROVIDERS[nome];
    const limiter = limitadorDe(nome);

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      try {
        // O RateLimiter garante o espaçamento entre chamadas a ESTE provedor.
        const resp = await limiter.executar(() =>
          fetchComTimeout(provider.url(cnpj), provider.headers(), 15000)
        );

        if (resp.status === 404) {
          cache.set(cnpj, null); // negativo também é cacheável
          return null;
        }
        if (ehTransitorio(resp.status)) {
          // Backoff exponencial: 1s, 2s, 4s... (com teto).
          const espera = Math.min(1000 * 2 ** (tentativa - 1), 8000);
          await sleep(espera);
          continue;
        }
        if (!resp.ok) {
          ultimoErro = new Error(`${nome} HTTP ${resp.status}`);
          break; // erro não-transitório: troca de provedor (failover)
        }

        const json = await resp.json();
        const empresa = provider.map(json);
        cache.set(cnpj, empresa);
        return empresa;
      } catch (err) {
        // Timeout / rede: trata como transitório.
        ultimoErro = err;
        const espera = Math.min(1000 * 2 ** (tentativa - 1), 8000);
        await sleep(espera);
      }
    }
    // Esgotou tentativas neste provedor → próximo (failover).
  }

  throw ultimoErro ?? new Error(`Falha ao consultar CNPJ ${cnpj}`);
}

/** fetch com AbortController para impor timeout. */
async function fetchComTimeout(url, headers, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(t);
  }
}

/**
 * BUSCA REVERSA (sócio → empresas).
 *
 * IMPORTANTE: as APIs REST gratuitas (BrasilAPI/ReceitaWS) NÃO oferecem
 * "dado um CPF, liste as empresas". Para isso há dois caminhos:
 *   (a) API paga (Casa dos Dados / CNPJá / BigDataCorp), ou
 *   (b) a BASE ABERTA DA RECEITA carregada no MySQL (recomendado em produção):
 *       SELECT empresa_cnpj FROM participacao WHERE socio_documento = ?
 *
 * Este stub usa o caminho (b) — consulta a própria base local já populada.
 * Implementação real fica em GrupoRepository.empresasDoSocio().
 */
export async function buscarEmpresasPorSocio(_documento) {
  return []; // resolvido localmente pelo DeepSearchService via repositório
}
