@echo off
setlocal EnableDelayedExpansion
title TubeVault - Personal YouTube Downloader

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "BACKEND=%ROOT%\backend"
set "FRONTEND=%ROOT%\frontend"
set "VENV_PY=%BACKEND%\.venv\Scripts\python.exe"
set "VENV_PIP=%BACKEND%\.venv\Scripts\pip.exe"
set "URL=http://127.0.0.1:8000"

echo ========================================================
echo   TubeVault - Personal YouTube Downloader (Local Mode)
echo ========================================================
echo.

REM 1. If TubeVault is already running on port 8000, just open the browser
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri '%URL%/api/status'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL%==0 (
  echo TubeVault is already running at %URL%
  echo Opening in your browser...
  start "" "%URL%"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

REM 2. First-run Python venv & dependency setup (if needed)
if not exist "%VENV_PY%" (
  echo [1/3] Setting up Python virtual environment...
  where python >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Python 3.12+ was not found in PATH.
    echo Please install Python from https://www.python.org/downloads/
    pause
    exit /b 1
  )
  python -m venv "%BACKEND%\.venv"
  if errorlevel 1 (
    echo ERROR: Failed to create Python virtual environment.
    pause
    exit /b 1
  )
  echo [2/3] Installing Python packages (yt-dlp, FastAPI, bundled FFmpeg)...
  "%VENV_PIP%" install -r "%BACKEND%\requirements.txt"
  if errorlevel 1 (
    echo ERROR: Failed to install backend requirements.
    pause
    exit /b 1
  )
)

REM 3. First-run Frontend build (if dist is missing)
if not exist "%FRONTEND%\dist\index.html" (
  echo [3/3] Building frontend UI bundle...
  where npm.cmd >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Node.js / npm was not found in PATH.
    echo Please install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
  )
  pushd "%FRONTEND%"
  if not exist "%FRONTEND%\node_modules" (
    call npm.cmd install
    if errorlevel 1 (
      popd
      echo ERROR: npm install failed.
      pause
      exit /b 1
    )
  )
  call npm.cmd run build
  if errorlevel 1 (
    popd
    echo ERROR: Frontend build failed.
    pause
    exit /b 1
  )
  popd
)

echo.
echo Starting local TubeVault server at %URL%
echo Your browser will open automatically as soon as the server is ready.
echo Keep this window open while downloading. Press Ctrl+C to stop.
echo.

REM Open browser cleanly once /api/status responds 200 OK
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 -Uri '%URL%/api/status'; if ($r.StatusCode -eq 200) { Start-Process '%URL%'; exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }"

"%VENV_PY%" -m uvicorn app.main:app --app-dir "%BACKEND%" --host 127.0.0.1 --port 8000

echo.
echo TubeVault server stopped.
pause
