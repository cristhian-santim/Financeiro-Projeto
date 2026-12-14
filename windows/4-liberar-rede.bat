@echo off
rem OPCIONAL: so se outros aparelhos (celular, outro PC) forem abrir o app. Clique com o botao DIREITO > "Executar como administrador".
chcp 65001 >nul
net session >nul 2>nul
if errorlevel 1 (
  echo Precisa abrir como administrador: botao direito neste arquivo ^> Executar como administrador.
  pause
  exit /b 1
)
netsh advfirewall firewall add rule name="Meu Financeiro" dir=in action=allow protocol=TCP localport=3100 profile=private
echo.
echo Pronto. Os outros aparelhos abrem http://IP-DESTE-PC:3100  (o IP aparece em "ipconfig", linha IPv4).
pause
