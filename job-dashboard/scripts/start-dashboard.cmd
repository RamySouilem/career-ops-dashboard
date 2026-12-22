@echo off
rem Double-click to start the job dashboard. Your browser opens on its own.
cd /d "%~dp0..\.."
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org and try again. & pause & exit /b 1)
if not exist node_modules (echo Installing career-ops dependencies, once... & call npm install --no-fund --no-audit)
node job-dashboard\server.mjs %*
if errorlevel 1 pause
