@echo off
rem Double-click to set up career-ops and its job dashboard on Windows.
rem The steps live in job-dashboard\install\install-windows.ps1; the policy flag lets
rem only that script run, for this one time, without changing any Windows setting.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0job-dashboard\install\install-windows.ps1"
echo.
pause
