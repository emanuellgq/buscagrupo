# =============================================================================
# Download do arquivo "Socios" da base aberta de CNPJ (Receita Federal).
# Fonte: espelho Casa dos Dados (CDN Cloudflare, mais rápido/estável).
#
# Baixa Socios0..9.zip + tabelas de lookup pequenas (Qualificacoes/Cnaes/
# Municipios/Naturezas). NÃO baixa Estabelecimentos/Empresas (pesados) — o
# enriquecimento cadastral é feito sob demanda via API no deep search.
#
# Uso:  powershell -ExecutionPolicy Bypass -File scripts/01_download_socios.ps1
# =============================================================================
param(
  [string]$Pasta = '2026-06-14',
  [string]$Destino = 'Q:\Desenvolvimento\BuscaGrupo\data\receita',
  # 'socios' (padrão) baixa Socios + lookups; 'empresas' baixa Empresas;
  # 'tudo' baixa ambos. Estabelecimentos (20GB) NÃO são baixados.
  [string]$Conjunto = 'socios'
)

$ErrorActionPreference = 'Stop'
$base = "https://dados-abertos-rf-cnpj.casadosdados.com.br/arquivos/$Pasta"

New-Item -ItemType Directory -Force -Path $Destino | Out-Null

$arquivos = @()
if ($Conjunto -eq 'socios' -or $Conjunto -eq 'tudo') {
  0..9 | ForEach-Object { $arquivos += "Socios$_.zip" }
  $arquivos += @('Qualificacoes.zip','Cnaes.zip','Municipios.zip','Naturezas.zip','Paises.zip')
}
if ($Conjunto -eq 'empresas' -or $Conjunto -eq 'tudo') {
  0..9 | ForEach-Object { $arquivos += "Empresas$_.zip" }
}

foreach ($a in $arquivos) {
  $url = "$base/$a"
  $out = Join-Path $Destino $a
  if ((Test-Path $out) -and (Get-Item $out).Length -gt 0) {
    Write-Host "[skip] $a (ja existe)"
    continue
  }
  Write-Host "[get ] $a ..."
  # curl.exe: robusto, com retry e retomada (-C -).
  & curl.exe -L --fail --retry 5 --retry-delay 3 -C - -o $out $url
  if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar $a (exit $LASTEXITCODE)" }
  $mb = [math]::Round((Get-Item $out).Length/1MB,1)
  Write-Host "[ok  ] $a  ($mb MB)"
}

Write-Host "Concluido. Arquivos em $Destino"
