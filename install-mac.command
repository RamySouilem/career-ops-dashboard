#!/bin/bash
# Double-click to set up career-ops and its job dashboard on a Mac, then put a
# "Job search" icon on the desktop. Safe to run again: every step checks first.
cd "$(dirname "$0")/career-ops" || exit 1
ROOT="$PWD"

say() { printf '\n\033[36m%s\033[0m\n' "$1"; }
ask() { printf '%s (y/n) ' "$1"; read -r a; case "$a" in y|Y|yes|Yes) return 0 ;; *) return 1 ;; esac; }
quit() { printf '\n%s\n' "$1"; printf 'Press Return to close. '; read -r _; exit 1; }
# career-ops needs Node.js 22.19 or newer (see "engines" in package.json)
node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>23||(a===23&&b>=4)||(a===22&&b>=19)?0:1)'; }
WHY="The lines above say why. If they mention the network, check your internet connection and run the installer again. Otherwise your computer is probably fine: download the newest version and try that one: https://github.com/RamySouilem/career-ops-dashboard"
step() { "$@" || quit "That step didn't finish. $WHY"; }

echo "career-ops: job dashboard installer"
echo "Folder: $ROOT"
echo "This takes 5 to 15 minutes and downloads about 600 MB. You can keep working meanwhile."

say "Step 1 of 5: Node.js (runs career-ops)"
if ! node_ok; then
  echo "career-ops needs Node.js version 22.19 or newer."
  if command -v brew >/dev/null 2>&1 && ask "Install Node.js now with Homebrew?"; then brew install node; fi
  if ! node_ok; then
    open "https://nodejs.org"
    quit "Install Node.js (the LTS version) from nodejs.org, which just opened, then run this installer again."
  fi
fi
echo "Node.js $(node --version) is ready."

say "Step 2 of 5: career-ops itself"
step npm install --no-fund --no-audit

say "Step 3 of 5: the browser career-ops uses to make PDFs and read job pages"
step npx --yes playwright install chromium

say "Step 4 of 5: the AI part (rates jobs and writes CVs)"
# npm ci installs the exact versions in package-lock.json, and refuses if that list is out of step
# with package.json. npm install sorts that out by itself.
(cd web && { npm ci --no-fund --no-audit || { echo "That did not work. Trying another way..."; npm install --no-fund --no-audit; }; } && npm run build) || quit "Installing the AI part didn't finish. $WHY"

say "Step 5 of 5: an AI tool to do the reading and writing"
export PATH="$HOME/.local/bin:$PATH"
if command -v claude >/dev/null 2>&1; then
  echo "Claude Code is installed."
else
  echo "The dashboard uses Claude Code, with your Claude account, to rate jobs and write CVs."
  echo "(Codex, Gemini CLI and other AI tools that career-ops supports work too, if you have one.)"
  if ask "Install Claude Code now?"; then
    # Anthropic's own installer: https://code.claude.com/docs/en/quickstart
    curl -fsSL https://claude.ai/install.sh | bash
  fi
fi
if command -v claude >/dev/null 2>&1 && ask "Sign in to Claude Code now? (needed once)"; then
  echo "Follow the sign-in steps. When you see a prompt, type /exit to come back here."
  claude
fi

say 'Adding a "Job search" icon to your desktop'
cat > "$HOME/Desktop/Job search.command" <<EOF
#!/bin/sh
exec "$ROOT/job-dashboard/scripts/start-dashboard.command"
EOF
chmod +x "$HOME/Desktop/Job search.command" "$ROOT/job-dashboard/scripts/start-dashboard.command"
echo 'Done. Double-click "Job search" on your desktop to open the dashboard.'

say "All set."
if ask "Open the dashboard now?"; then exec "$ROOT/job-dashboard/scripts/start-dashboard.command"; fi
