@echo off
rem Run this after replacing assets\top.png with a new header picture.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update-header-image.ps1"
pause
