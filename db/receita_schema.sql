-- =============================================================================
-- Tabelas BRUTAS da base aberta de CNPJ (Receita Federal) — staging do ETL.
-- Carregamos apenas o arquivo "Socios" (habilita QSA com documento + busca
-- reversa) e pequenas tabelas de lookup. O cadastral (razão social, capital,
-- CNAE) é enriquecido sob demanda pela API no deep search.
--
-- Layout dos CSVs: separador ';', aspas '"', encoding LATIN1, SEM cabeçalho.
-- Os índices são criados pelo importador APÓS o COPY (carga muito mais rápida).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- SOCIOS (arquivo SOCIOCSV) — 11 colunas, na ordem do layout oficial.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rf_socio (
  cnpj_basico         CHAR(8),                 -- 1  CNPJ base (8 dígitos) da EMPRESA
  identificador_socio SMALLINT,                -- 2  1=PJ, 2=PF, 3=estrangeiro
  nome_socio          VARCHAR(255),            -- 3  nome do sócio (ou razão social, se PJ)
  cnpj_cpf_socio      VARCHAR(14),             -- 4  CNPJ (PJ) ou CPF mascarado ***NNNNNN**
  qualificacao_socio  VARCHAR(5),              -- 5  código da qualificação
  data_entrada        VARCHAR(8),              -- 6  AAAAMMDD
  pais                VARCHAR(5),              -- 7  código do país
  repres_legal        VARCHAR(11),             -- 8  CPF do representante legal
  nome_repres         VARCHAR(255),            -- 9
  qual_repres         VARCHAR(5),              -- 10
  faixa_etaria        VARCHAR(2)               -- 11
);

-- -----------------------------------------------------------------------------
-- EMPRESAS (arquivo EMPRECSV) — 7 colunas. Dá razão social + capital social
-- (essenciais para listar o grupo e para o algoritmo do CNPJ Mãe).
-- capital_social vem com vírgula decimal ("1000000,00") → guardamos como texto
-- e convertemos na leitura (replace(',','.')::numeric).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rf_empresa (
  cnpj_basico        CHAR(8),                 -- 1
  razao_social       VARCHAR(255),            -- 2
  natureza_juridica  VARCHAR(5),              -- 3  código
  qualificacao_resp  VARCHAR(5),              -- 4  código
  capital_social     VARCHAR(20),             -- 5  texto com vírgula decimal
  porte              VARCHAR(2),              -- 6  00/01/03/05
  ente_federativo    VARCHAR(255)             -- 7
);

-- -----------------------------------------------------------------------------
-- LOOKUPS (cada arquivo: 2 colunas — código;descrição)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rf_qualificacao (codigo VARCHAR(5) PRIMARY KEY, descricao VARCHAR(255));
CREATE TABLE IF NOT EXISTS rf_cnae         (codigo VARCHAR(7) PRIMARY KEY, descricao VARCHAR(255));
CREATE TABLE IF NOT EXISTS rf_municipio    (codigo VARCHAR(7) PRIMARY KEY, descricao VARCHAR(255));
CREATE TABLE IF NOT EXISTS rf_natureza     (codigo VARCHAR(5) PRIMARY KEY, descricao VARCHAR(255));
CREATE TABLE IF NOT EXISTS rf_pais         (codigo VARCHAR(5) PRIMARY KEY, descricao VARCHAR(255));
