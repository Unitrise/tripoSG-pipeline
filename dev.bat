@echo off
echo Starting TripoSG Text-to-3D...
echo.
echo [1] Starting FastAPI backend on http://localhost:8000
echo [2] Starting Next.js frontend on http://localhost:3000
echo.
echo Open http://localhost:3000 in your browser.
echo.

cd /d "%~dp0"

start "FastAPI Backend" cmd /k "cd /d %~dp0 && .venv\Scripts\activate.bat && uvicorn api.main:app --host 0.0.0.0 --port 8000 --reload"
start "Next.js Frontend" cmd /k "cd /d %~dp0\client && npm run dev"
