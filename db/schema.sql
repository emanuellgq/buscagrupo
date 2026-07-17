-- =============================================================================
-- BuscaGrupo — DDL PostgreSQL 15+
-- Mapeamento de grupos econômicos (empresas, sócios e relacionamentos).
--
-- Modelo de grafo "achatado" em tabelas relacionais:
--   empresa        = nós do tipo Pessoa Jurídica (dados cadastrais + QSA resolvido)
--   socio          = nós da teia (PF ou PJ) identificados pelo documento
--   participacao   = ARESTA: "socio X participa da empresa Y" (o QSA)
--   grupo_economico= cluster conexo identificado pela varredura, com o CNPJ Mãe
--
-- A chave de ligação é sempre o DOCUMENTO normalizado (só dígitos), permitindo
-- traversal de grafo e UPSERT idempotente (ON CONFLICT) na busca recursiva.
--
-- Requer PostgreSQL 15+ por causa de UNIQUE ... NULLS NOT DISTINCT.
-- Aplicar com:  psql -U postgres -d busca_grupo -f db/schema.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- GRUPO ECONÔMICO
-- Cluster conexo descoberto pela varredura. O CNPJ Mãe é preenchido pelo
-- CnpjMaeService ao final do deep search.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS grupo_economico (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome               VARCHAR(255),                         -- razão social do CNPJ Mãe
  cnpj_mae           CHAR(14),                             -- controladora/holding/matriz inferida
  capital_total      NUMERIC(18,2)   NOT NULL DEFAULT 0,   -- soma do capital dos membros
  qtd_empresas       INTEGER         NOT NULL DEFAULT 0,
  qtd_socios         INTEGER         NOT NULL DEFAULT 0,
  documento_origem   VARCHAR(14),                          -- documento raiz da busca
  criado_em          TIMESTAMPTZ     NOT NULL DEFAULT now(),
  atualizado_em      TIMESTAMPTZ     NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_grupo_cnpj_mae ON grupo_economico (cnpj_mae);

-- -----------------------------------------------------------------------------
-- EMPRESA (nó Pessoa Jurídica) — um registro por CNPJ.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS empresa (
  cnpj                CHAR(14)        PRIMARY KEY,          -- CNPJ só dígitos
  razao_social        VARCHAR(255),
  nome_fantasia       VARCHAR(255),
  capital_social      NUMERIC(18,2)   NOT NULL DEFAULT 0,
  data_abertura       DATE,                                 -- p/ inferir a empresa mais antiga
  natureza_juridica   VARCHAR(150),
  cnae_principal      VARCHAR(10),                          -- ex.: 6462000 (holding não-financeira)
  cnae_descricao      VARCHAR(255),
  porte               VARCHAR(50),
  situacao_cadastral  VARCHAR(50),                          -- ATIVA / BAIXADA / SUSPENSA
  is_matriz           BOOLEAN         NOT NULL DEFAULT true, -- estabelecimento 0001
  uf                  CHAR(2),
  municipio           VARCHAR(120),
  is_cnpj_mae         BOOLEAN         NOT NULL DEFAULT false,-- setado pelo algoritmo do CNPJ Mãe
  score_mae           NUMERIC(10,4)   NOT NULL DEFAULT 0,    -- score de controladora calculado
  grupo_id            BIGINT          REFERENCES grupo_economico (id) ON DELETE SET NULL,
  fonte               VARCHAR(40),                          -- provedor (brasilapi, cnpjws, ...)
  consultado_em       TIMESTAMPTZ,
  criado_em           TIMESTAMPTZ     NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ     NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_empresa_grupo    ON empresa (grupo_id);
CREATE INDEX IF NOT EXISTS idx_empresa_cnae     ON empresa (cnae_principal);
CREATE INDEX IF NOT EXISTS idx_empresa_capital  ON empresa (capital_social);
CREATE INDEX IF NOT EXISTS idx_empresa_abertura ON empresa (data_abertura);

-- -----------------------------------------------------------------------------
-- SOCIO (nó da teia — PF ou PJ), identificado pelo documento.
-- A Receita mascara o CPF no QSA (***NNNNNN**), então documento pode ser
-- parcial — por isso a identidade lógica é (documento, nome).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS socio (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  documento       VARCHAR(14)     NOT NULL,                 -- CPF (mascarado) ou CNPJ
  nome            VARCHAR(255),
  tipo_pessoa     VARCHAR(2)      NOT NULL DEFAULT 'PF' CHECK (tipo_pessoa IN ('PF','PJ')),
  faixa_etaria    VARCHAR(30),
  criado_em       TIMESTAMPTZ     NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ     NOT NULL DEFAULT now(),
  -- NULLS NOT DISTINCT (PG15+): trata nomes nulos como iguais, evitando
  -- duplicar o mesmo sócio sem nome.
  CONSTRAINT uq_socio_doc_nome UNIQUE NULLS NOT DISTINCT (documento, nome)
);
CREATE INDEX IF NOT EXISTS idx_socio_documento ON socio (documento);
CREATE INDEX IF NOT EXISTS idx_socio_tipo      ON socio (tipo_pessoa);

-- -----------------------------------------------------------------------------
-- PARTICIPACAO (aresta: socio --participa--> empresa). É o QSA materializado.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS participacao (
  id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa_cnpj        CHAR(14)        NOT NULL REFERENCES empresa (cnpj) ON DELETE CASCADE,
  socio_id            BIGINT          NOT NULL REFERENCES socio (id)    ON DELETE CASCADE,
  qualificacao        VARCHAR(150),                         -- Sócio-Administrador, Presidente...
  qualificacao_codigo VARCHAR(10)     NOT NULL DEFAULT '',
  data_entrada        DATE,
  percentual_capital  NUMERIC(7,4),                         -- quando disponível
  criado_em           TIMESTAMPTZ     NOT NULL DEFAULT now(),
  CONSTRAINT uq_participacao UNIQUE (empresa_cnpj, socio_id, qualificacao_codigo)
);
CREATE INDEX IF NOT EXISTS idx_part_empresa ON participacao (empresa_cnpj);
CREATE INDEX IF NOT EXISTS idx_part_socio   ON participacao (socio_id);

-- -----------------------------------------------------------------------------
-- LOG DE BUSCA (auditoria de jobs de deep search)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS busca_log (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  documento_origem  VARCHAR(14)     NOT NULL,
  grupo_id          BIGINT,
  profundidade_max  INTEGER         NOT NULL DEFAULT 0,
  nos_visitados     INTEGER         NOT NULL DEFAULT 0,
  status            VARCHAR(15)     NOT NULL DEFAULT 'EM_ANDAMENTO'
                      CHECK (status IN ('EM_ANDAMENTO','CONCLUIDO','ERRO')),
  erro_msg          TEXT,
  iniciado_em       TIMESTAMPTZ     NOT NULL DEFAULT now(),
  finalizado_em     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_log_documento ON busca_log (documento_origem);
CREATE INDEX IF NOT EXISTS idx_log_grupo     ON busca_log (grupo_id);

-- =============================================================================
-- VIEWS para consumo em Power BI / DAX (modelagem flat para o modelo estrela).
-- =============================================================================

-- Aresta legível: quem é sócio de quem, com nomes resolvidos.
CREATE OR REPLACE VIEW vw_rede_societaria AS
SELECT
  p.id                  AS participacao_id,
  e.grupo_id            AS grupo_id,
  e.cnpj                AS empresa_cnpj,
  e.razao_social        AS empresa_razao_social,
  e.is_cnpj_mae         AS empresa_eh_mae,
  s.documento           AS socio_documento,
  s.nome                AS socio_nome,
  s.tipo_pessoa         AS socio_tipo,
  p.qualificacao        AS qualificacao,
  p.data_entrada        AS data_entrada
FROM participacao p
JOIN empresa e ON e.cnpj = p.empresa_cnpj
JOIN socio   s ON s.id   = p.socio_id;

-- Dimensão Empresa pronta para o Power BI.
CREATE OR REPLACE VIEW vw_dim_empresa AS
SELECT
  e.cnpj, e.razao_social, e.nome_fantasia, e.capital_social, e.data_abertura,
  e.cnae_principal, e.cnae_descricao, e.situacao_cadastral, e.uf, e.municipio,
  e.is_cnpj_mae, e.score_mae, e.grupo_id,
  g.nome              AS grupo_nome,
  g.cnpj_mae          AS grupo_cnpj_mae
FROM empresa e
LEFT JOIN grupo_economico g ON g.id = e.grupo_id;

-- Resumo por grupo (fato agregado).
CREATE OR REPLACE VIEW vw_resumo_grupo AS
SELECT
  g.id                AS grupo_id,
  g.nome              AS grupo_nome,
  g.cnpj_mae,
  g.capital_total,
  COUNT(DISTINCT e.cnpj)     AS qtd_empresas,
  COUNT(DISTINCT p.socio_id) AS qtd_socios_distintos
FROM grupo_economico g
LEFT JOIN empresa e      ON e.grupo_id = g.id
LEFT JOIN participacao p ON p.empresa_cnpj = e.cnpj
GROUP BY g.id, g.nome, g.cnpj_mae, g.capital_total;
