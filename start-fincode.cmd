@echo off
rem Fincode CRM: открыть страницу приложения (двойной щелчок).
rem Если сервер ещё не запущен — поднимаем его через скрытый «сторож» и открываем страницу.
setlocal
set "APP_DIR=%~dp0"
cd /d "%APP_DIR%"

netstat -ano | findstr /R /C:"127.0.0.1:4173 .*LISTENING" >nul
if not errorlevel 1 goto open

start "" wscript.exe "%APP_DIR%start-fincode.vbs"
timeout /t 2 /nobreak >nul

:open
start "" "http://127.0.0.1:4173"
endlocal
