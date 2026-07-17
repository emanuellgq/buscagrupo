// =============================================================================
// DeepSearchService — BUSCA RECURSIVA DA TEIA SOCIETÁRIA (núcleo do sistema).
//
// Motor PRIMÁRIO: base aberta da Receita carregada localmente (rf_socio +
// rf_empresa). Tudo roda no Postgres — sem rate limit, com QSA completo
// (documento dos sócios) e busca reversa real (sócio → empresas). É isto que
// materializa o grupo econômico (ex.: M. Dias Branco a partir da Piraque).
//
// FALLBACK: se a base ainda não foi importada, cai no modo API (consulta só a
// empresa-raiz + seu QSA via BrasilAPI, sem expandir a teia).
//
// Estratégia: BFS por camadas, em CNPJ base (8 dígitos). Conjunto `visitados`
// quebra ciclos; MAX_DEPTH limita a profundidade; MAX_NODES limita o tamanho.
// =============================================================================
import { consultarCnpj } from '../clients/CnpjClient.js';
import * as repo from '../repositories/GrupoRepository.js';
import { inferirCnpjMae } from './CnpjMaeService.js';
import {
  soDigitos, tipoPessoa, cnpjBasico, cnpjMatrizDeBasico,
} from '../utils/documento.js';
import { query } from '../config/db.js';

const MAX_DEPTH = Number(process.env.DEEP_SEARCH_MAX_DEPTH || 1);
const MAX_NODES = Number(process.env.DEEP_SEARCH_MAX_NODES || 200);
// Guarda anti-ruído: se uma pessoa física é sócia de MAIS que isto, é tratada
// como "hub" (contador/advogado/administrador de massa) e NÃO expande a teia —
// senão o grupo é poluído com empresas alheias. Configurável no .env.
const MAX_EMPRESAS_POR_SOCIO = Number(process.env.EXPANDIR_SOCIO_MAX_EMPRESAS || 150);

/** Mapeia código de porte da Receita para texto. */
function porteTexto(c) {
  return { '00': null, '01': 'MICRO EMPRESA', '03': 'EPP', '05': 'DEMAIS' }[c] ?? null;
}

/**
 * Monta o objeto Empresa (shape do upsertEmpresa) a partir do cadastral local.
 * cnae/uf/município/abertura ficam nulos (vêm dos Estabelecimentos, que são
 * complementares e não foram carregados); são enriquecidos via API se preciso.
 */
function empresaDeReceita(basico, cad) {
  return {
    cnpj: cnpjMatrizDeBasico(basico),
    razaoSocial: cad?.razao_social ?? null,
    nomeFantasia: null,
    capitalSocial: Number(cad?.capital_social ?? 0),
    dataAbertura: null,
    naturezaJuridica: cad?.natureza_juridica ?? null,
    cnaePrincipal: null,
    cnaeDescricao: null,
    porte: porteTexto(cad?.porte),
    situacao: null,
    uf: null,
    municipio: null,
    fonte: 'receita',
  };
}

/**
 * Executa o deep search a partir de um documento raiz (CPF ou CNPJ).
 * @returns {Promise<{grupoId, grupo, empresas, rede}>}
 */
export async function mapearGrupo(documentoRaiz, usuario = null) {
  const raiz = soDigitos(documentoRaiz);
  const grupoId = await repo.criarGrupo(raiz);

  const logRows = await query(
    `INSERT INTO busca_log (documento_origem, grupo_id, profundidade_max, usuario)
     VALUES ($1,$2,$3,$4) RETURNING id`,
    [raiz, grupoId, MAX_DEPTH, usuario]
  );
  const logId = logRows[0].id;

  try {
    const temBase = await repo.baseReceitaCarregada();

    if (!temBase) {
      // ---- Fallback API (sem base): mapeia só a raiz + QSA, sem expandir ----
      await mapearViaApi(raiz, grupoId);
    } else {
      // ---- Modo principal: teia via base da Receita ----
      await mapearViaReceita(raiz, grupoId);
    }

    // Protege a empresa pesquisada como candidata a holding (nunca é "ponte").
    const raizCnpj = tipoPessoa(raiz) === 'PJ' ? cnpjMatrizDeBasico(cnpjBasico(raiz)) : null;
    const { cnpjMae, scores } = await inferirCnpjMae(grupoId, raizCnpj);
    await repo.consolidarGrupo(grupoId, cnpjMae, scores);

    const nos = (await query(
      `SELECT COUNT(*)::int AS n FROM empresa WHERE grupo_id = $1`, [grupoId]
    ))[0].n;
    await query(
      `UPDATE busca_log SET status='CONCLUIDO', nos_visitados=$1, finalizado_em=now()
        WHERE id=$2`, [nos, logId]
    );

    return { grupoId, ...(await repo.carregarGrupo(grupoId)) };
  } catch (err) {
    await query(
      `UPDATE busca_log SET status='ERRO', erro_msg=$1, finalizado_em=now() WHERE id=$2`,
      [String(err.message).slice(0, 2000), logId]
    );
    throw err;
  }
}

// ---------------------------------------------------------------------------
// MODO RECEITA — BFS na base local. Aqui mora a descoberta do grupo.
// ---------------------------------------------------------------------------
async function mapearViaReceita(raiz, grupoId) {
  const visitados = new Set();          // cnpj_basico já processados (anti-ciclo)
  const fila = [];                      // { basico, depth }

  if (tipoPessoa(raiz) === 'PJ') {
    fila.push({ basico: cnpjBasico(raiz), depth: 0 });
  } else {
    // Raiz é PF: descobre as empresas dela pelo CPF (mascarado no padrão da Receita).
    const mascara = mascararCpf(raiz);
    const rows = await query(
      `SELECT DISTINCT cnpj_basico FROM rf_socio WHERE cnpj_cpf_socio = $1`,
      [mascara]
    );
    rows.forEach((r) => fila.push({ basico: r.cnpj_basico, depth: 0 }));
  }

  while (fila.length > 0 && visitados.size < MAX_NODES) {
    const { basico, depth } = fila.shift();
    if (visitados.has(basico)) continue;
    visitados.add(basico);

    // 1) Cadastral local (razão social + capital) → persiste a empresa.
    const cad = await repo.empresaReceita(basico);
    const empresa = empresaDeReceita(basico, cad);
    await repo.upsertEmpresa(empresa, grupoId);
    const cnpj = empresa.cnpj;

    // 2) QSA local (sócios da empresa) com documento + qualificação.
    const qsa = await repo.qsaReceita(basico);
    for (const s of qsa) {
      const socioId = await repo.upsertSocio({
        documento: s.documento, nome: s.nome, faixaEtaria: s.faixa_etaria,
      });
      if (socioId) {
        await repo.upsertParticipacao(cnpj, socioId, {
          qualificacao: s.qualificacao,
          qualificacaoCodigo: s.qualificacao_codigo,
          dataEntrada: s.data_entrada,
        });
      }

      if (depth >= MAX_DEPTH) continue;

      if (Number(s.identificador) === 1) {
        // Sócio PJ → expande direto para o CNPJ base dele (cadeia de holding).
        // Pode descer até MAX_DEPTH — é assim que se chega às controladoras de topo.
        const b2 = cnpjBasico(s.documento);
        if (b2 && !visitados.has(b2)) fila.push({ basico: b2, depth: depth + 1 });
      } else if (depth === 0) {
        // Sócio PF/estrangeiro → busca reversa (outras empresas da pessoa) SOMENTE
        // a partir da empresa RAIZ. Isso revela as empresas irmãs do grupo sem o
        // efeito dominó do depth≥1 — em que um diretor em vários conselhos faria a
        // teia "saltar" para grupos alheios (ex.: Piraquê → Bunge). Não bloqueamos
        // por cargo: em S.A. abertas os administradores em comum são o ÚNICO elo do
        // grupo na base. Negócios pessoais que vazam são removidos pelo filtro da IA.
        const outras = await repo.empresasDoSocioReceita(s.nome, s.documento);
        // "Hub" (sócio de dezenas/centenas de empresas) não caracteriza grupo.
        if (outras.length <= MAX_EMPRESAS_POR_SOCIO) {
          for (const b2 of outras) {
            if (!visitados.has(b2)) fila.push({ basico: b2, depth: depth + 1 });
          }
        }
      }
    }
  }
}

/**
 * ENRIQUECIMENTO CADASTRAL sob demanda. A base local não carregou os
 * Estabelecimentos, então CNAE/UF/município/situação/data ficam nulos. Aqui
 * buscamos esses campos via API (BrasilAPI) só para os CNPJs pedidos (empresa
 * consultada + holding), atualizamos o banco e devolvemos os campos ao front.
 * Limitado a poucos CNPJs por chamada para respeitar o rate limit externo.
 * @param {number} grupoId
 * @param {string[]} cnpjsRaw
 * @returns {Promise<Record<string, object>>} mapa cnpj → campos cadastrais
 */
export async function enriquecerEmpresas(grupoId, cnpjsRaw = []) {
  const cnpjs = [...new Set((cnpjsRaw || []).map(soDigitos).filter((c) => c.length === 14))].slice(0, 6);
  const out = {};
  for (const cnpj of cnpjs) {
    try {
      const emp = await consultarCnpj(cnpj);
      if (!emp) continue;
      await repo.upsertEmpresa({ ...emp, cnpj }, grupoId);
      out[cnpj] = {
        cnae_principal: emp.cnaePrincipal,
        cnae_descricao: emp.cnaeDescricao,
        situacao_cadastral: emp.situacao,
        data_abertura: emp.dataAbertura,
        natureza_juridica: emp.naturezaJuridica,
        porte: emp.porte,
        uf: emp.uf,
        municipio: emp.municipio,
        capital_social: emp.capitalSocial,
      };
    } catch { /* falha em um CNPJ não derruba os demais */ }
  }
  return out;
}

/** Mascara um CPF de 11 dígitos no padrão da Receita: ***NNNNNN** (posições 4–9). */
function mascararCpf(cpf) {
  const d = soDigitos(cpf).padStart(11, '0');
  return `***${d.slice(3, 9)}**`;
}

// ---------------------------------------------------------------------------
// MODO API (fallback) — sem base local: mapeia apenas a empresa-raiz + QSA.
// ---------------------------------------------------------------------------
async function mapearViaApi(raiz, grupoId) {
  if (tipoPessoa(raiz) !== 'PJ') return; // sem base não há como partir de um CPF
  const empresa = await consultarCnpj(raiz);
  if (!empresa) return;
  await repo.upsertEmpresa(empresa, grupoId);
  for (const s of empresa.qsa) {
    const socioId = await repo.upsertSocio(s);
    if (socioId) await repo.upsertParticipacao(empresa.cnpj, socioId, s);
  }
}
