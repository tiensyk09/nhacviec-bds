@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js LTS tai https://nodejs.org & pause & exit /b 1)
call npm install --no-fund --no-audit || (pause & exit /b 1)
node cai-dat.mjs
pause
