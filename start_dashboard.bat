@echo off
cd /d "%~dp0"
echo ========================================================================
echo  Connecticut Real Estate Statistical Analytics Dashboard (2001-2024)
echo ========================================================================
echo.
set PYTHON_EXE=D:\ProgramData\conda_envs\realestate_stats\python.exe

if not exist "%PYTHON_EXE%" (
    echo [ERROR] Conda environment not found at D:\ProgramData\conda_envs\realestate_stats
    pause
    exit /b 1
)

if not exist "data\real_estate_clean.parquet" (
    echo [INFO] Running one-time ETL to generate data\real_estate_clean.parquet ...
    "%PYTHON_EXE%" backend\etl.py
)

echo [INFO] Starting FastAPI + Statistical Engine on http://127.0.0.1:8000 ...
echo [INFO] Waiting for server to be ready before opening browser...

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "$deadline = (Get-Date).AddSeconds(60); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { Start-Process 'http://127.0.0.1:8000'; break } } catch {} Start-Sleep -Milliseconds 300 }"

"%PYTHON_EXE%" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
