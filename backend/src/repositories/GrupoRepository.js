// =============================================================================
// GrupoRepository — persistência idempotente (UPSERT) das entidades do grafo.
//
// Cada método é seguro para reexecução durante o deep search: usa
// INSERT ... ON CONFLICT DO UPDATE (PostgreSQL), então rodar a busca de novo
// apenas atualiza os dados em vez de duplicar.
// =============================================================================
import { pool, query } from '../config/db.js';
import { tipoPessoa } from '../utils/documento.js';

/** UPSERT de uma empresa (nó PJ). Retorna o CNPJ. */
export async function upsertEmpresa(e, grupoId = null) {
  await query(
    `INSERT INTO empresa
       (cnpj, razao_social, nome_fantasia, capital_social, data_abertura,
        natureza_juridica, cnae_principal, cnae_descricao, porte,
        situacao_cadastral, is_matriz, uf, municipio, fonte, consultado_em, grupo_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now(), $15)
     ON CONFLICT (cnpj) DO UPDATE SET
       razao_social      = EXCLUDED.razao_social,
       nome_fantasia     = EXCLUDED.nome_fantasia,
       capital_social    = EXCLUDED.capital_social,
       data_abertura     = EXCLUDED.data_abertura,
       natureza_juridica = EXCLUDED.natureza_juridica,
       cnae_principal    = EXCLUDED.cnae_principal,
       cnae_descricao    = EXCLUDED.cnae_descricao,
       porte             = EXCLUDED.porte,
       situacao_cadastral= EXCLUDED.situacao_cadastral,
       is_matriz         = EXCLUDED.is_matriz,
       uf                = EXCLUDED.uf,
       municipio         = EXCLUDED.municipio,
       fonte             = EXCLUDED.fonte,
       consultado_em     = now(),
       atualizado_em     = now(),
       grupo_id          = COALESCE(EXCLUDED.grupo_id, empresa.grupo_id)`,
    [
      e.cnpj, e.razaoSocial, e.nomeFantasia, e.capitalSocial, e.dataAbertura,
      e.naturezaJuridica, e.cnaePrincipal, e.cnaeDescricao, e.porte,
      e.situacao, e.cnpj.slice(8, 12) === '0001', e.uf, e.municipio,
      e.fonte, grupoId,
    ]
  );
  return e.cnpj;
}

/** UPSERT de um sócio (nó PF/PJ). Retorna o id interno (RETURNING). */
export async function upsertSocio(s) {
  const tipo = tipoPessoa(s.documento);
  const rows = await query(
    `INSERT INTO socio (documento, nome, tipo_pessoa, faixa_etaria)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (documento, nome) DO UPDATE SET
       tipo_pessoa  = EXCLUDED.tipo_pessoa,
       faixa_etaria = COALESCE(EXCLUDED.faixa_etaria, socio.faixa_etaria),
       atualizado_em = now()
     RETURNING id`,
    [s.documento || '', s.nome ?? null, tipo, s.faixaEtaria ?? null]
  );
  return rows[0]?.id ?? null;
}

/** UPSERT de uma participação (aresta empresa↔sócio). */
export async function upsertParticipacao(empresaCnpj, socioId, q) {
  await query(
    `INSERT INTO participacao
       (empresa_cnpj, socio_id, qualificacao, qualificacao_codigo, data_entrada)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (empresa_cnpj, socio_id, qualificacao_codigo) DO UPDATE SET
       qualificacao = EXCLUDED.qualificacao,
       data_entrada = COALESCE(EXCLUDED.data_entrada, participacao.data_entrada)`,
    [empresaCnpj, socioId, q.qualificacao ?? null, q.qualificacaoCodigo ?? '', q.dataEntrada ?? null]
  );
}

/**
 * BUSCA REVERSA local: dado o documento de um sócio, retorna os CNPJs de
 * outras empresas em que ele aparece — usando o que já foi persistido em
 * `participacao`. Mantido por compatibilidade; a teia profunda usa a base
 * bruta da Receita (rf_socio) via empresasDoSocioReceita().
 */
export async function empresasDoSocio(documento) {
  if (!documento) return [];
  const rows = await query(
    `SELECT DISTINCT p.empresa_cnpj AS cnpj
       FROM participacao p
       JOIN socio s ON s.id = p.socio_id
      WHERE s.documento = $1`,
    [documento]
  );
  return rows.map((r) => r.cnpj);
}

// ===========================================================================
// Acesso à BASE BRUTA DA RECEITA (rf_socio) — motor real da teia societária.
// ===========================================================================

/** True se a base de sócios da Receita já foi carregada. */
export async function baseReceitaCarregada() {
  try {
    const rows = await query(`SELECT 1 FROM rf_socio LIMIT 1`);
    return rows.length > 0;
  } catch {
    return false; // tabela ainda não existe
  }
}

/**
 * QSA local de uma empresa (por CNPJ base de 8 dígitos), direto da Receita.
 * Traz o documento do sócio (mascarado p/ PF, CNPJ p/ PJ) e a descrição da
 * qualificação resolvida pelo lookup.
 */
export async function qsaReceita(cnpjBasico) {
  return query(
    `SELECT s.identificador_socio                        AS identificador,
            s.nome_socio                                 AS nome,
            s.cnpj_cpf_socio                             AS documento,
            s.qualificacao_socio                         AS qualificacao_codigo,
            COALESCE(q.descricao, s.qualificacao_socio)  AS qualificacao,
            CASE WHEN s.data_entrada ~ '^[0-9]{8}$' AND s.data_entrada <> '00000000'
                 THEN to_char(to_date(s.data_entrada,'YYYYMMDD'),'YYYY-MM-DD')
            END                                          AS data_entrada,
            s.faixa_etaria                               AS faixa_etaria
       FROM rf_socio s
       LEFT JOIN rf_qualificacao q ON q.codigo = s.qualificacao_socio
      WHERE s.cnpj_basico = $1`,
    [cnpjBasico]
  );
}

/**
 * Cadastral local de uma empresa (por CNPJ base), a partir de rf_empresa:
 * razão social + capital social (vírgula → ponto) + natureza jurídica resolvida.
 * Retorna null se a base de Empresas ainda não foi carregada / não achou.
 */
export async function empresaReceita(cnpjBasico) {
  try {
    const rows = await query(
      `SELECT e.cnpj_basico,
              e.razao_social,
              NULLIF(replace(e.capital_social, ',', '.'), '')::numeric AS capital_social,
              COALESCE(n.descricao, e.natureza_juridica) AS natureza_juridica,
              e.porte
         FROM rf_empresa e
         LEFT JOIN rf_natureza n ON n.codigo = e.natureza_juridica
        WHERE e.cnpj_basico = $1
        LIMIT 1`,
      [cnpjBasico]
    );
    return rows[0] ?? null;
  } catch {
    return null; // tabela ainda não existe
  }
}

/**
 * BUSCA REVERSA na base da Receita: dado (nome, documento) de um sócio,
 * retorna os CNPJs base de TODAS as empresas em que ele aparece.
 * É isto que descobre as demais empresas do grupo.
 */
export async function empresasDoSocioReceita(nome, documento) {
  const rows = await query(
    `SELECT DISTINCT cnpj_basico
       FROM rf_socio
      WHERE nome_socio = $1 AND cnpj_cpf_socio = $2`,
    [nome, documento]
  );
  return rows.map((r) => r.cnpj_basico);
}

/** Cria um grupo econômico e devolve o id (RETURNING). */
export async function criarGrupo(documentoOrigem) {
  const rows = await query(
    `INSERT INTO grupo_economico (documento_origem) VALUES ($1) RETURNING id`,
    [documentoOrigem]
  );
  return rows[0].id;
}

/** Vincula todas as empresas de um conjunto a um grupo. */
export async function vincularEmpresasAoGrupo(cnpjs, grupoId) {
  if (!cnpjs.length) return;
  // = ANY($2) aceita um array nativo do Postgres — sem montar placeholders.
  await query(
    `UPDATE empresa SET grupo_id = $1 WHERE cnpj = ANY($2)`,
    [grupoId, cnpjs]
  );
}

/** Aplica o resultado do algoritmo do CNPJ Mãe e consolida o grupo. */
export async function consolidarGrupo(grupoId, cnpjMae, scoresPorCnpj) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Zera e seta a flag da mãe.
    await client.query(`UPDATE empresa SET is_cnpj_mae = false WHERE grupo_id = $1`, [grupoId]);
    if (cnpjMae) {
      await client.query(`UPDATE empresa SET is_cnpj_mae = true WHERE cnpj = $1`, [cnpjMae]);
    }

    // Persiste os scores calculados.
    for (const [cnpj, score] of Object.entries(scoresPorCnpj)) {
      await client.query(`UPDATE empresa SET score_mae = $1 WHERE cnpj = $2`, [score, cnpj]);
    }

    // Atualiza o agregado do grupo.
    await client.query(
      `UPDATE grupo_economico g SET
         cnpj_mae      = $1,
         nome          = (SELECT razao_social FROM empresa WHERE cnpj = $1),
         qtd_empresas  = (SELECT COUNT(*) FROM empresa WHERE grupo_id = $2),
         qtd_socios    = (SELECT COUNT(DISTINCT p.socio_id)
                            FROM participacao p
                            JOIN empresa e ON e.cnpj = p.empresa_cnpj
                           WHERE e.grupo_id = $2),
         capital_total = (SELECT COALESCE(SUM(capital_social),0)
                            FROM empresa WHERE grupo_id = $2),
         atualizado_em = now()
       WHERE g.id = $2`,
      [cnpjMae, grupoId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Carrega o grupo completo (empresas + arestas) para devolver ao front. */
export async function carregarGrupo(grupoId) {
  const [grupo] = await query(`SELECT * FROM grupo_economico WHERE id = $1`, [grupoId]);
  const empresas = await query(`SELECT * FROM vw_dim_empresa WHERE grupo_id = $1`, [grupoId]);
  const rede = await query(`SELECT * FROM vw_rede_societaria WHERE grupo_id = $1`, [grupoId]);
  // Não geramos mais nome heurístico — a IA determina o nome (ou a ausência dele).
  return { grupo, empresas, rede };
}
