@echo off
rem ===== PI system launcher =====
rem Double-click: start local service (wallpaper API), then open the app.
rem Arg http : open http://127.0.0.1:8899 (enables auto-save to folder)
cd /d "%~dp0"

set "PYW="

where pythonw.exe >nul 2>nul && set "PYW=pythonw.exe"
if not defined PYW where python.exe >nul 2>nul && set "PYW=python.exe"

if not defined PYW for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
  if exist "%%~fD\pythonw.exe" if not defined PYW set "PYW=%%~fD\pythonw.exe"
)

if not defined PYW if exist "%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe" set "PYW=%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe"
if not defined PYW if exist "%LOCALAPPDATA%\Programs\Python\Python312\pythonw.exe" set "PYW=%LOCALAPPDATA%\Programs\Python\Python312\pythonw.exe"
if not defined PYW if exist "C:\Python313\pythonw.exe" set "PYW=C:\Python313\pythonw.exe"
if not defined PYW if exist "C:\Python312\pythonw.exe" set "PYW=C:\Python312\pythonw.exe"

if not defined PYW for /d %%D in ("%USERPROFILE%\.workbuddy\binaries\python\versions\*") do (
  if exist "%%~fD\pythonw.exe" if not defined PYW set "PYW=%%~fD\pythonw.exe"
)

if not defined PYW goto NOPY
if not exist "%~dp0launch.pyw" goto NOLAUNCH

start "" "%PYW%" "%~dp0launch.pyw" %*
exit /b 0

:NOPY
echo.
echo   [!] Python not found on this PC.
echo   Opening index.html directly. Wallpaper will be DOWNLOADED, not applied.
echo.
start "" "%~dp0index.html"
timeout /t 6 >nul
exit /b 1

:NOLAUNCH
echo.
echo   [!] launch.pyw is missing next to start.bat.
echo.
start "" "%~dp0index.html"
timeout /t 6 >nul
exit /b 1
