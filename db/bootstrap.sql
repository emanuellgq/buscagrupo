-- Bootstrap do banco — rode UMA vez conectado como superusuário (postgres).
--   psql -U postgres -f db/bootstrap.sql
-- Cria o usuário da aplicação e o banco. Depois aplique o schema:
--   psql -U busca_grupo -d busca_grupo -f db/schema.sql

-- Usuário da aplicação (ajuste a senha conforme o .env do backend).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'busca_grupo') THEN
    CREATE ROLE busca_grupo LOGIN PASSWORD 'changeme';
  END IF;
END $$;

-- Banco (CREATE DATABASE não roda dentro de bloco DO/transação, por isso
-- usamos \gexec para criar só se não existir).
SELECT 'CREATE DATABASE busca_grupo OWNER busca_grupo'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'busca_grupo')
\gexec
