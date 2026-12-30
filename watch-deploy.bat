@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\watch-deploy.ps1" %*
pause
