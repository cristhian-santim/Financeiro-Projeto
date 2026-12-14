@echo off
rem Cria a "senha" (token) para entrar no app pelo navegador. Rode UMA vez, com o app ja ligado ou nao.
chcp 65001 >nul
title Criar token
cd /d "%~dp0.."
rem a pasta dos dados (C:\meu-financeiro-dados por padrao no Windows) e definida no proprio app: igual para todos os atalhos e para o npm
set "NOME=navegador"
set /p NOME=Nome para este token (aperte Enter para usar "navegador"): 
echo.
echo Seu token aparece UMA unica vez, na linha abaixo que comeca com fin_ . Copie e guarde.
echo.
call npm run --silent token:create -- "%NOME%"
echo.
echo Copiar: selecione o texto com o mouse e aperte Enter (ou clique com o botao direito).
echo Depois cole na tela de entrada do app (http://localhost:3100).
pause
