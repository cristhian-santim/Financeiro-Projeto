@echo off
rem Importa o backup (.json) do app antigo. Arraste o arquivo .json para cima deste arquivo, ou de dois cliques e digite o caminho.
chcp 65001 >nul
title Importar backup
cd /d "%~dp0.."
if not defined FINANCEIRO_DATA_DIR set "FINANCEIRO_DATA_DIR=C:\meu-financeiro-dados"
set "ARQ=%~1"
if "%ARQ%"=="" set /p ARQ=Cole aqui o caminho do arquivo de backup .json e aperte Enter: 
set "ARQ=%ARQ:"=%"
if not exist "%ARQ%" (
  echo Nao achei o arquivo: %ARQ%
  pause
  exit /b 1
)
echo.
echo Isto SUBSTITUI os dados do app pelos do backup. Pare o app (feche a janela do 1-iniciar) antes.
pause
call npm run import -- "%ARQ%"
echo.
pause
