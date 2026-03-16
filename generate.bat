@echo off
setlocal
cd /d "%~dp0"
call .venv\Scripts\activate.bat
python -m scripts.text_to_3d %*
