@echo off
setlocal
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $desktop = [Environment]::GetFolderPath('Desktop'); $lnk = $ws.CreateShortcut((Join-Path $desktop 'TubeVault.lnk')); $lnk.TargetPath = '%ROOT%\start.bat'; $lnk.WorkingDirectory = '%ROOT%'; $lnk.Description = 'Launch TubeVault Local YouTube Downloader'; $lnk.IconLocation = 'shell32.dll,220'; $lnk.Save(); Write-Host 'Desktop shortcut created:' (Join-Path $desktop 'TubeVault.lnk')"

echo.
echo You can now double-click "TubeVault" on your Desktop anytime to start the local server!
pause
