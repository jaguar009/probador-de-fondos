@echo off
setlocal
cd /d "%~dp0"
set "PROBADOR_NODE=%~dp0runtime\node.exe"
if not exist "%PROBADOR_NODE%" (
  where node.exe >nul 2>nul
  if errorlevel 1 (
    echo Se requiere Node.js 22 o posterior para abrir el probador.
    pause
    exit /b 1
  )
  set "PROBADOR_NODE=node.exe"
)
if not defined PORT set "PORT=8787"
echo Abre http://127.0.0.1:%PORT% en tu navegador.
echo Pulsa Ctrl+C en esta ventana para cerrar el probador.
"%PROBADOR_NODE%" "%~dp0server.mjs"
if errorlevel 1 pause
