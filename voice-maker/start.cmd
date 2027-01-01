@echo off
title Chemban voice
cd /d "%~dp0"
set VOICE_SITE=
env\Scripts\python.exe -I maker.py %*
pause
