@echo off
setlocal
cd /d "%~dp0" || goto failed
where node.exe >nul 2>nul || goto node_missing
where npm.cmd >nul 2>nul || goto node_missing
if not exist "node_modules\.package-lock.json" goto install
if exist "node_modules\hexo\bin\hexo" goto launch
:install
echo Installing dependencies from package-lock.json...
call npm.cmd ci
if errorlevel 1 goto failed
:launch
node.exe studio\server.mjs
if errorlevel 1 goto failed
exit /b 0
:node_missing
echo Please install Node.js 24 with npm, then reopen this file.
:failed
echo Unable to start the local editor. Please check the message above.
pause
exit /b 1
