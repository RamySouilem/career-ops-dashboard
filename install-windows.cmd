@echo off
rem Double-click to set up career-ops and its job dashboard on Windows.
rem The steps live in career-ops\job-dashboard\scripts\install-windows.ps1; the policy flag lets
rem only that script run, for this one time, without changing any Windows setting.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0career-ops\job-dashboard\scripts\install-windows.ps1"
echo.
pause
