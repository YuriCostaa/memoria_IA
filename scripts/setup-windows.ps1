# memoria-ia: configura um PC Windows (idempotente: pode rodar de novo sem estragar nada).
# Verifica o que existe, instala o que falta, registra MCP e tarefas agendadas.
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1 [-Vault <pasta>] [-VaultRemote <url git do cofre>]
param(
  [string]$Vault = "$env:USERPROFILE\Documents\memoria_vault",
  [string]$VaultRemote = ""
)
$ErrorActionPreference = 'Continue'
$Repo = Split-Path -Parent $PSScriptRoot
$Mem  = Join-Path $Repo 'bin\memoria.js'
function Step($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Has($c)  { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ";$env:USERPROFILE\.gemini\bin;C:\Program Files\Git\cmd" }
RefreshPath
$report = [ordered]@{}

Step '1. Git'
if (-not (Has git)) { winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements; RefreshPath }
$report.git = if (Has git) { (git --version) } else { 'FALTA (instale manualmente)' }

Step '2. Node >= 22.5'
$nodeOk = $false
if (Has node) { $v = [version](node -v).TrimStart('v'); $nodeOk = ($v -ge [version]'22.5.0') }
if (-not $nodeOk) { winget install --id OpenJS.NodeJS -e --source winget --accept-package-agreements --accept-source-agreements; RefreshPath }
$report.node = if (Has node) { node -v } else { 'FALTA' }

Step '3. Claude Code'
if (-not (Has claude)) { if (Has npm) { npm install -g '@anthropic-ai/claude-code'; RefreshPath } }
$report.claude = if (Has claude) { (claude --version) } else { 'FALTA - instale pelo metodo oficial e rode de novo' }

Step '4. Antigravity CLI (agy)'
if (-not (Has agy)) { winget search antigravity 2>&1 | Out-Host; $report.agy_dica = 'Se nao achou no winget, baixe o Antigravity CLI no site oficial e rode de novo.' }
$report.agy = if (Has agy) { (agy --version 2>&1 | Select-Object -First 1) } else { 'FALTA' }

Step '5. Cofre'
if (-not (Has node)) { throw 'Sem Node nao da para continuar.' }
if ($VaultRemote -and -not (Test-Path (Join-Path $Vault '.git'))) { git clone $VaultRemote $Vault }
node $Mem init $Vault
if ($VaultRemote -and -not (git -C $Vault remote)) { git -C $Vault remote add origin $VaultRemote }
$report.cofre = $Vault

Step '6. MCP (memoria) no Claude Code e no Antigravity'
if (Has claude) { if (-not ((claude mcp list 2>&1) -match 'memoria')) { claude mcp add --scope user memoria -- node $Mem mcp | Out-Host }; $report.claude_mcp = 'ok' } else { $report.claude_mcp = 'pulado (sem claude)' }
# Antigravity (CLI e IDE) leem o mesmo arquivo global. Gravamos nele direto: funciona mesmo sem o 'agy' no PATH.
$mcpFile = Join-Path $env:USERPROFILE '.gemini\config\mcp_config.json'
New-Item -ItemType Directory -Force (Split-Path $mcpFile) | Out-Null
$cfg = if (Test-Path $mcpFile) { try { Get-Content $mcpFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $null } } else { $null }
if (-not $cfg) { $cfg = [pscustomobject]@{} }
if (-not $cfg.PSObject.Properties['mcpServers']) { $cfg | Add-Member -NotePropertyName mcpServers -NotePropertyValue ([pscustomobject]@{}) }
$entry = [pscustomobject]@{ command = 'node'; args = @($Mem, 'mcp'); disabled = $false }
if ($cfg.mcpServers.PSObject.Properties['memoria']) { $cfg.mcpServers.memoria = $entry } else { $cfg.mcpServers | Add-Member -NotePropertyName memoria -NotePropertyValue $entry }
[IO.File]::WriteAllText($mcpFile, ($cfg | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding $false))
$report.antigravity_mcp = "ok ($mcpFile) - vale para CLI e IDE; reinicie o IDE"

Step '7. Tarefas agendadas (sem LLM, sem gastar token)'
$node = (Get-Command node).Source
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
$a1 = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument "--headless `"$node`" `"$Mem`" sync-all" -WorkingDirectory $Repo
$t1 = @((New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)), (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME))
Register-ScheduledTask -TaskName 'memoria-ia-sync' -Action $a1 -Trigger $t1 -Settings $settings -Force | Out-Null
$a2 = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument "--headless `"$node`" `"$Mem`" serve" -WorkingDirectory $Repo
$s2 = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName 'memoria-ia-bridge' -Action $a2 -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME) -Settings $s2 -Force | Out-Null
Start-ScheduledTask -TaskName 'memoria-ia-bridge'
$report.tarefas = 'memoria-ia-sync, memoria-ia-bridge'

Step '8. Ponte do Muse (extensao do Chrome)'
node $Mem bridge-install | Out-Host
$report.muse = 'MANUAL: chrome://extensions > Modo do desenvolvedor > Carregar sem compactacao > ' + (Join-Path $Repo 'extension')

Step '9. Primeira importacao e verificacao'
node $Mem sync-all | Out-Host
Start-Sleep 2
try { $report.servidor = (Invoke-RestMethod http://127.0.0.1:47831/ping | ConvertTo-Json -Compress) } catch { $report.servidor = 'NAO RESPONDE' }
$report.conversas = (node $Mem list --limit 1000 | Measure-Object -Line).Lines

Step 'RESUMO'
$report.GetEnumerator() | ForEach-Object { '{0,-12} {1}' -f $_.Key, $_.Value }
Write-Host "`nPendente com o usuario: login do Claude e do Antigravity (conta Google), e carregar a extensao no Chrome." -ForegroundColor Yellow
