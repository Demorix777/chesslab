@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install from https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\ws (
  echo Installing dependencies...
  call npm install --no-audit --no-fund
)
start "" http://localhost:8099
node server.js
echo.
echo Server stopped.
pause
