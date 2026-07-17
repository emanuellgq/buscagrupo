#!/usr/bin/env bash
# =============================================================================
# Importa os CSVs da Receita (extraídos dos .zip) para o PostgreSQL via \copy.
#
# Uso:
#   PGPASSWORD=admin bash scripts/02_import_receita.sh socios     # Socios + lookups
#   PGPASSWORD=admin bash scripts/02_import_receita.sh empresas   # Empresas
#   PGPASSWORD=admin bash scripts/02_import_receita.sh all        # tudo
#
# Cada .zip contém 1 CSV (separador ';', aspas '"', LATIN1, sem cabeçalho) com
# nome sem extensão (ex.: K3241.K03200Y0.D60614.SOCIOCSV). Extraímos um a um
# para poupar disco e fazemos \copy. Índices são criados ao final (carga rápida).
# =============================================================================
set -euo pipefail

PSQL="/c/Program Files/PostgreSQL/18/bin/psql.exe"
HOSTARGS="-U postgres -h localhost -p 5432 -d busca_grupo"
DATA="Q:/Desenvolvimento/BuscaGrupo/data/receita"
TMP="$DATA/_extract"
ALVO="${1:-all}"

mkdir -p "$TMP"

psqlc() { "$PSQL" $HOSTARGS -v ON_ERROR_STOP=1 -c "$1"; }

# Extrai o único CSV de um zip e faz \copy para a tabela informada.
copy_zip() {
  local zip="$1" tabela="$2"
  [ -f "$zip" ] || { echo "  [faltando] $zip"; return; }
  rm -f "$TMP"/*
  # Usa o bsdtar do Windows (libarchive) — lê ZIP e aceita caminhos com "Q:".
  # O tar do Git Bash é GNU tar e NÃO lê ZIP.
  ( cd "$TMP" && /c/Windows/System32/tar.exe -xf "$zip" )
  local nome; nome="$(ls "$TMP" | head -n1)"
  local win="$DATA/_extract/$nome"
  echo "  [copy] $(basename "$zip") -> $tabela"
  "$PSQL" $HOSTARGS -v ON_ERROR_STOP=1 -c \
    "\copy $tabela FROM '$win' WITH (FORMAT csv, DELIMITER ';', QUOTE '\"', ENCODING 'LATIN1', NULL '')"
  rm -f "$TMP"/*
}

import_socios() {
  echo "== Socios =="
  psqlc "TRUNCATE rf_socio;"
  for i in 0 1 2 3 4 5 6 7 8 9; do copy_zip "$DATA/Socios$i.zip" rf_socio; done
  echo "== Lookups =="
  psqlc "TRUNCATE rf_qualificacao;"; copy_zip "$DATA/Qualificacoes.zip" rf_qualificacao
  psqlc "TRUNCATE rf_cnae;";         copy_zip "$DATA/Cnaes.zip"         rf_cnae
  psqlc "TRUNCATE rf_municipio;";    copy_zip "$DATA/Municipios.zip"    rf_municipio
  psqlc "TRUNCATE rf_natureza;";     copy_zip "$DATA/Naturezas.zip"     rf_natureza
  psqlc "TRUNCATE rf_pais;";         copy_zip "$DATA/Paises.zip"        rf_pais
  echo "== Índices Socios =="
  psqlc "CREATE INDEX IF NOT EXISTS idx_rfsocio_basico  ON rf_socio (cnpj_basico);"
  psqlc "CREATE INDEX IF NOT EXISTS idx_rfsocio_reverse ON rf_socio (nome_socio, cnpj_cpf_socio);"
  psqlc "ANALYZE rf_socio;"
}

import_empresas() {
  echo "== Empresas =="
  psqlc "TRUNCATE rf_empresa;"
  for i in 0 1 2 3 4 5 6 7 8 9; do copy_zip "$DATA/Empresas$i.zip" rf_empresa; done
  echo "== Índice Empresas =="
  psqlc "CREATE INDEX IF NOT EXISTS idx_rfempresa_basico ON rf_empresa (cnpj_basico);"
  psqlc "ANALYZE rf_empresa;"
}

case "$ALVO" in
  socios)   import_socios ;;
  empresas) import_empresas ;;
  all)      import_socios; import_empresas ;;
  *) echo "Alvo inválido: $ALVO (use socios|empresas|all)"; exit 1 ;;
esac

echo "Contagens:"
psqlc "SELECT 'rf_socio' t, count(*) FROM rf_socio UNION ALL SELECT 'rf_empresa', count(*) FROM rf_empresa;"
echo "OK."
