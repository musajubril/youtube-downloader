@echo off
setlocal
title TubeVault - Personal YouTube Downloader

set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"

echo ============================================
echo   Starting TubeVault YouTube Downloader
echo ============================================

if not exist "%FRONTEND%\dist\index.html" (
  echo Building frontend bundle...
  pushd "%FRONTEND%"
  call npm.cmd run build
  popd
)

echo.
echo Starting local server at http://127.0.0.1:8000
echo Press Ctrl+C to stop.
echo.

start "" "http://127.0.0.1:8000"
"%BACKEND%\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "%BACKEND%" --host 127.0.0.1 --port 8000
