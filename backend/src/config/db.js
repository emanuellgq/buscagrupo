// =============================================================================
// Pool de conexões PostgreSQL (node-postgres / pg).
// Um pool reaproveita conexões — essencial sob a carga de um deep search que
// dispara muitos UPSERTs em sequência.
// =============================================================================
import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'busca_grupo',
  max: 10,
  idleTimeoutMillis: 30000,
  // No Azure Database for PostgreSQL, SSL costuma ser obrigatório.
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

/**
 * Helper para queries; usa placeholders posicionais do Postgres ($1, $2, ...)
 * e retorna apenas as linhas (result.rows).
 */
export async function query(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}
