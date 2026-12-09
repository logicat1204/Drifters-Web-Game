@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js 24 o 26 LTS: https://nodejs.org
  pause
  exit /b 1
)
node -e "if(!['24', '26'].includes(process.versions.node.split('.')[0])) process.exit(1)"
if errorlevel 1 (
  echo JUGAR.bat requiere Node.js 24 o 26 LTS. Version detectada:
  node --version
  pause
  exit /b 1
)
if not exist "node_modules\ws\package.json" goto install
if not exist "node_modules\mongodb\package.json" goto install
goto play
:install
echo Preparando el servidor...
call npm ci --omit=dev --ignore-scripts
if errorlevel 1 (
  echo No se pudieron instalar las dependencias. Revisa tu conexion y vuelve a abrir JUGAR.bat.
  pause
  exit /b 1
)
:play
start "" "http://127.0.0.1:4173"
node server.mjs
pause
