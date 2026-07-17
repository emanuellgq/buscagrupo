# =============================================================================
# BuscaGrupo — sobe a aplicação com LINK PÚBLICO usando o banco LOCAL.
# Uso: clique direito > "Executar com PowerShell", ou:
#   powershell -ExecutionPolicy Bypass -File iniciar-publico.ps1
#
# Requisitos: PostgreSQL rodando (serviço Windows) e backend/.env preenchido
# (DB_* e ANTHROPIC_API_KEY). O link trycloudflare.com muda a cada execução.
# =============================================================================
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

# 1) Garante o build do front (servido pelo back na mesma origem)
if (-not (Test-Path "$root\frontend\dist\index.html")) {
  Write-Host "Construindo o front-end..." -ForegroundColor Cyan
  Push-Location "$root\frontend"; npm run build; Pop-Location
}

# 2) Sobe a API (que também serve o app) em processo separado
Write-Host "Iniciando a API em http://localhost:3001 ..." -ForegroundColor Cyan
Start-Process -WorkingDirectory "$root\backend" -FilePath "node" -ArgumentList "src/server.js" -WindowStyle Minimized
Start-Sleep -Seconds 3

# 3) Abre o túnel público (mantém esta janela aberta enquanto quiser o link no ar)
Write-Host "Abrindo o link público (Cloudflare)..." -ForegroundColor Green
Write-Host "Deixe esta janela aberta. Procure a URL https://...trycloudflare.com abaixo." -ForegroundColor Yellow
& "$root\tools\cloudflared.exe" tunnel --url http://localhost:3001
