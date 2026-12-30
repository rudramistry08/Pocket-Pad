@echo on
setlocal
cd /d "%~dp0"
title PocketPad - Windows Gamepad Server

if not exist ".venv\Scripts\python.exe" (
  echo.
  echo [ERROR] PocketPad's Python environment was not found.
  echo Run Install.bat in this same folder first.
  echo.
  pause
  exit /b 1
)

set PYTHONUNBUFFERED=1
echo.
echo Starting PocketPad. Keep this window open while playing.
echo Startup details and errors are also saved to pocketpad.log.
echo.
".venv\Scripts\python.exe" -u server.py --port 8765
set "EXITCODE=%ERRORLEVEL%"
echo.
echo PocketPad process ended with exit code %EXITCODE%.
echo Check pocketpad.log in this folder for detailed diagnostics.
echo.
pause
exit /b %EXITCODE%
