# Sets up career-ops and its job dashboard on Windows, then puts a "Job search" icon on
# the desktop. Started by install-windows.cmd in the career-ops folder. Safe to run again:
# every step checks first and skips what is already done.

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root

function Say($text) { Write-Host ''; Write-Host $text -ForegroundColor Cyan }
function Ask($question) { (Read-Host "$question (y/n)") -match '^\s*(y|yes)\s*$' }
function Stop-Install($text) { Write-Host ''; Write-Host $text -ForegroundColor Yellow; exit 1 }
function Update-PathFromSystem {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
# career-ops needs Node.js 22.19 or newer (see "engines" in package.json)
function Test-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  $v = ((& node --version) -replace '^v', '').Split('.') | ForEach-Object { [int]$_ }
  return ($v[0] -gt 23) -or ($v[0] -eq 23 -and $v[1] -ge 4) -or ($v[0] -eq 22 -and $v[1] -ge 19)
}
function Invoke-Step($what, [scriptblock]$run) {
  & $run
  if ($LASTEXITCODE -ne 0) { Stop-Install "$what didn't finish. The lines above say why. If they mention the network, check your internet connection and run the installer again. Otherwise your computer is probably fine: download the newest version and try that one: https://github.com/RamySouilem/career-ops-dashboard" }
}
$hasWinget = [bool](Get-Command winget -ErrorAction SilentlyContinue)

Write-Host 'career-ops: job dashboard installer' -ForegroundColor Cyan
Write-Host "Folder: $root"
Write-Host 'This takes 5 to 15 minutes and downloads about 600 MB. You can keep working meanwhile.'

Say 'Step 1 of 5: Node.js (runs career-ops)'
if (-not (Test-Node)) {
  Write-Host 'career-ops needs Node.js version 22.19 or newer.'
  if ($hasWinget -and (Ask 'Install Node.js now?')) {
    & winget install --id OpenJS.NodeJS.LTS --exact
    Update-PathFromSystem
  }
  if (-not (Test-Node)) {
    Start-Process 'https://nodejs.org'
    Stop-Install 'Install Node.js (the LTS version) from nodejs.org, which just opened, then run this installer again.'
  }
}
Write-Host "Node.js $(& node --version) is ready."

Say 'Step 2 of 5: career-ops itself'
Invoke-Step 'Installing career-ops' { & npm install --no-fund --no-audit }

Say 'Step 3 of 5: the browser career-ops uses to make PDFs and read job pages'
Invoke-Step 'Installing the browser' { & npx --yes playwright install chromium }

Say 'Step 4 of 5: the AI part (rates jobs and writes CVs)'
Push-Location (Join-Path $root 'web')
try {
  # npm ci installs the exact versions in package-lock.json, and refuses if that list is out of step
  # with package.json. npm install sorts that out by itself.
  Invoke-Step 'Installing the AI part' {
    & npm ci --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) {
      Write-Host 'That did not work. Trying another way...'
      & npm install --no-fund --no-audit
    }
  }
  Invoke-Step 'Building the AI part' { & npm run build }
} finally { Pop-Location }

Say 'Step 5 of 5: an AI tool to do the reading and writing'
if (Get-Command claude -ErrorAction SilentlyContinue) {
  Write-Host 'Claude Code is installed.'
} else {
  Write-Host 'The dashboard uses Claude Code, with your Claude account, to rate jobs and write CVs.'
  Write-Host '(Codex, Gemini CLI and other AI tools that career-ops supports work too, if you have one.)'
  if ($hasWinget -and (Ask 'Install Claude Code now?')) {
    & winget install --id Anthropic.ClaudeCode --exact
    Update-PathFromSystem
  } elseif (-not $hasWinget) {
    Write-Host 'Install it from https://code.claude.com/docs/en/quickstart, then sign in once.'
  }
}
if ((Get-Command claude -ErrorAction SilentlyContinue) -and (Ask 'Sign in to Claude Code now? (needed once; a window opens)')) {
  Write-Host 'In the new window, follow the sign-in steps. When you see a prompt, type /exit to close it.'
  Start-Process powershell -ArgumentList '-NoExit', '-Command', 'claude' -Wait
}

Say 'Adding a "Job search" icon to your desktop'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path $desktop 'Job search.lnk'))
$link.TargetPath = Join-Path $root 'job-dashboard\scripts\start-dashboard.cmd'
$link.WorkingDirectory = $root
$link.Description = 'Open the career-ops job dashboard'
$link.Save()
Write-Host 'Done. Double-click "Job search" on your desktop to open the dashboard.'

Say 'All set.'
if (Ask 'Open the dashboard now?') { Start-Process (Join-Path $root 'job-dashboard\scripts\start-dashboard.cmd') -WorkingDirectory $root }
