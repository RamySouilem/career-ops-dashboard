#!/bin/sh
# Double-click to start the job dashboard on macOS. Your browser opens on its own.
cd "$(dirname "$0")/../.." || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Get it from https://nodejs.org and try again."
  read -r _; exit 1
fi
[ -d node_modules ] || { echo "Installing career-ops dependencies, once..."; npm install --no-fund --no-audit; }
node job-dashboard/server.mjs "$@" || read -r _
