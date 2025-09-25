@echo off
REM === Папка проекта ===
cd /d D:\project-root\frontend

REM === Выберем порт ===
set PORT=3000

REM === Определим команду live-server (глобальный или через npx) ===
where live-server >nul 2>&1
if errorlevel 1 (
  set LSCMD=npx live-server
) else (
  set LSCMD=live-server
)

REM === Стартуем сервер БЕЗ авто-открытия браузера (чтобы не трогать cmd/start) ===
echo Запуск локального сервера на http://127.0.0.1:%PORT%/index.html
start "LIVE_SERVER" "%ComSpec%" /c %LSCMD% --port=%PORT% --no-browser

REM === Дадим серверу секунду подняться и откроем браузер через PowerShell ===
powershell -NoProfile -Command "Start-Sleep -Seconds 1; Start-Process 'http://127.0.0.1:%PORT%/index.html'"

echo.
echo Сервер запущен. Если страница не открылась, открой вручную: http://127.0.0.1:%PORT%/index.html
echo Закройте окно LIVE_SERVER, чтобы остановить сервер.
pause
