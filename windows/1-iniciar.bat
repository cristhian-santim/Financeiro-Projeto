@echo off
rem Meu Financeiro - instala (se precisar), monta e liga o servidor. Dois cliques neste arquivo.
chcp 65001 >nul
title Meu Financeiro (deixe esta janela aberta)
cd /d "%~dp0.."
rem a pasta dos dados (C:\meu-financeiro-dados por padrao no Windows) e definida no proprio app: igual para todos os atalhos e para o npm

where node >nul 2>nul
if errorlevel 1 goto sem_node

echo.
echo === Meu Financeiro ===
echo Os dados ficam em C:\meu-financeiro-dados (o servidor mostra o caminho ao ligar).
echo.
echo [1/3] Instalando pecas (na primeira vez demora alguns minutos)...
call npm install
if errorlevel 1 goto erro
echo.
echo [2/3] Montando o app (demora cerca de 1 minuto)...
call npm run build
if errorlevel 1 goto erro
echo.
echo [3/3] Ligando. O navegador abre sozinho em alguns segundos.
echo       Quando aparecer "Ready", esta tudo certo. NAO feche esta janela.
echo.
start "" cmd /c "timeout /t 10 >nul & start http://localhost:3100"
call npm run serve
echo.
echo O servidor parou. Se foi um erro, tire foto/print desta janela.
pause
exit /b 0

:sem_node
echo.
echo O Node.js nao esta instalado. Veja o PASSO 1 em docs\windows.md
echo (ou rode no PowerShell:  winget install OpenJS.NodeJS.LTS  e abra esta janela de novo).
pause
exit /b 1

:erro
echo.
echo DEU ERRO. Tire um print desta janela inteira e mande para quem esta ajudando.
pause
exit /b 1
