@echo on
setlocal
cd /d "%~dp0"
title PocketPad - Diagnostics

echo.
echo POCKETPAD DIAGNOSTICS
echo =====================
echo Folder: %CD%
echo.

if not exist ".venv\Scripts\python.exe" (
  echo [FAIL] .venv Python not found. Run Install.bat first.
  goto :done
)

echo [1] Python version:
".venv\Scripts\python.exe" --version

echo.
echo [2] Installed package check:
".venv\Scripts\python.exe" -c "import aiohttp, vgamepad; print('aiohttp import: OK'); print('vgamepad import: OK')"
if errorlevel 1 echo [FAIL] One or more Python packages could not be imported.

echo.
echo [3] Local IP addresses:
ipconfig | findstr /i "IPv4"

echo.
echo [4] Port 8765 status:
netstat -ano | findstr ":8765"
if errorlevel 1 echo No process is currently listening on port 8765.

echo.
echo [5] Attempting to create a virtual Xbox controller:
".venv\Scripts\python.exe" -c "import vgamepad as vg; g=vg.VX360Gamepad(); g.reset(); g.update(); print('Virtual Xbox controller: OK')"
if errorlevel 1 echo [FAIL] Virtual controller creation failed. Check ViGEmBus driver installation.

echo.
echo Diagnostic output is visible above. Send a screenshot or the contents of pocketpad.log.
:done
echo.
pause
