@echo off
cd /d "%~dp0"
if not exist ".local-data\azotrace.sqlite" (
  node setup.mjs
  if errorlevel 1 goto failed
)
echo.
echo Azotrace: http://127.0.0.1:3140
echo Mantenha esta janela aberta enquanto utiliza a aplicacao.
node server.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Ocorreu um erro. Verifique a instalacao do Node.js e as mensagens acima.
pause
exit /b 1
