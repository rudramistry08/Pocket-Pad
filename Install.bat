@echo on
setlocal
cd /d "%~dp0"
title PocketPad - Installer

 echo.
echo ========================================
echo             POCKETPAD INSTALLER
echo ========================================
echo.
echo This window will stay open and show any installation errors.
echo Installation errors will remain visible in this window.
echo.

where py >nul 2>&1
if errorlevel 1 goto :no_python
py -3 --version
if errorlevel 1 goto :no_python

if not exist ".venv\Scripts\python.exe" (
  echo.
  echo [1/3] Creating the PocketPad Python environment...
  py -3 -m venv .venv
  if errorlevel 1 goto :failed
) else (
  echo.
  echo [1/3] Existing Python environment found.
)

echo.
echo [2/3] Updating pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto :failed

echo.
echo [3/3] Installing PocketPad dependencies...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto :failed

echo.
echo Checking that the Python packages can be imported...
".venv\Scripts\python.exe" -c "import aiohttp, vgamepad; print('aiohttp:', aiohttp.__version__); print('vgamepad:', getattr(vgamepad, '__version__', 'installed'))"
if errorlevel 1 goto :failed

echo.
echo ========================================
echo INSTALLATION COMPLETED
echo ========================================
echo.
echo Next: double-click Run.bat.
echo If Windows asks about network access, allow Python on Private networks only
 echo when your PC is connected to your trusted home Wi-Fi.
echo.
pause
exit /b 0

:no_python
echo.
echo [ERROR] Python 3 was not found through the Windows Python Launcher.
echo Install Python 3 from https://www.python.org/downloads/windows/
echo During setup, enable the Python Launcher and Add Python to PATH.
goto :failed

:failed
echo.
echo ========================================
echo INSTALLATION FAILED
echo ========================================
echo Read the error shown above, then run Diagnose.bat if needed.
echo.
pause
exit /b 1
