@echo off
rem Double-click to start the job dashboard. Your browser opens on its own.
cd /d "%~dp0..\.."
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org and try again. & pause & exit /b 1)
node job-dashboard\start.mjs %*
if errorlevel 1 pause
