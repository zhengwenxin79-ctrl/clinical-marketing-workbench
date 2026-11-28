@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo [1/2] Starting Workbuddy 8899 bridge...
start "Workbuddy-8899" cmd /k "python -X utf8 tools\workbuddy_mailbox_bridge.py"
echo [2/2] Starting Workbench HTTP preview on port 5500...
start "Workbench-5500" cmd /k "python -m http.server 5500 --directory workbench\领域工作台"
timeout /t 2 >nul
start "" "http://127.0.0.1:5500/index.html"
echo Done! Please keep the two terminal windows open while using the workbench.
