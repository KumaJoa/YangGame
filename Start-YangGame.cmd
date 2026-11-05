@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if %errorlevel% equ 0 (
  node.exe server.js
) else if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" (
  "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" server.js
) else (
  echo Node.js 20 or later is required. Install Node.js and try again.
)
pause
