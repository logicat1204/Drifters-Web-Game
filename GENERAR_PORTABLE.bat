@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto need_node
where npm.cmd >nul 2>nul
if errorlevel 1 goto need_node
node -e "process.exit(process.arch === 'x64' && ['24', '26'].includes(process.versions.node.split('.')[0]) ? 0 : 1)"
if errorlevel 1 goto need_node

call npm.cmd ls --all --silent >nul 2>nul
if not errorlevel 1 goto build
echo Preparando las dependencias del empaquetado...
call npm.cmd ci --include=dev --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto failed

:build
call npm.cmd run build:windows -- --prompt-version
if errorlevel 1 goto failed
echo.
echo Portable generado. El archivo ZIP se encuentra en release.
pause
exit /b 0

:need_node
echo Para generar el portable, instala Node.js 24 o 26 LTS de 64 bits con npm.
pause
exit /b 1

:failed
echo.
echo No se pudo completar el empaquetado. Revisa el mensaje anterior.
pause
exit /b 1
