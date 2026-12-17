@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js y vuelve a abrir EditorLore.bat.
  pause
  exit /b 1
)
node EditorLore\servidor.mjs
pause
