@echo off
setlocal
cd /d "%~dp0\.."

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not on PATH.
  goto fail
)

where git >nul 2>&1
if errorlevel 1 (
  echo Git is not on PATH.
  goto fail
)

node scripts\commit-settings.mjs
if errorlevel 1 goto fail

echo.
pause
exit /b 0

:fail
echo.
pause
exit /b 1