@echo off
setlocal
cd /d "%~dp0\.."

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not on PATH. Install Node.js or open a shell where node works.
  goto fail
)

if not exist ".env" (
  echo Missing .env in the project root. Copy .env.example to .env and set the paths.
  goto fail
)

echo Updating Telegram CIDR in the active Clash Verge profile...
node scripts\update-telegram.mjs
if errorlevel 1 goto fail

echo.
echo Syncing profiles and writing repository rule files...
node scripts\sync-profiles.mjs
if errorlevel 1 goto fail

echo.
echo All steps finished.
pause
exit /b 0

:fail
echo.
echo Stopped with an error.
pause
exit /b 1