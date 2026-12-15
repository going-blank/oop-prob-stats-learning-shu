@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "APP_TAG=DiscreteMath"
set "HOST=127.0.0.1"
set "PORT=8768"
set "URL=http://%HOST%:%PORT%/"
set "PYTHONDONTWRITEBYTECODE=1"

:: Switch into script directory BEFORE changing codepage so Chinese paths (e.g. 我的云端硬盘) never break
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
    echo [%APP_TAG%] Error: Failed to enter directory "%~dp0"
    pause
    exit /b 1
)

chcp 65001 >nul 2>nul

:: Locate a real working Python 3 executable (skip broken WindowsApps Store stubs)
set "PY_CMD="
call :find_python
if not defined PY_CMD (
    echo [%APP_TAG%] Error: Working Python 3 not found.
    echo Please install Python 3 from https://www.python.org/downloads/ and check "Add Python to PATH".
    popd >nul 2>nul
    pause
    exit /b 1
)

:: Probe /api/ping directly via http.client (bypasses Windows/Clash system proxy completely)
call :check_ping
if not errorlevel 1 (
    echo [%APP_TAG%] Local server is already healthy on %URL%
    start "" "%URL%"
    popd >nul 2>nul
    exit /b 0
)

:: If port is bound but /api/ping failed, clean up stale DiscreteMath server.py process
netstat -ano -p TCP | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo [%APP_TAG%] Port %PORT% is occupied but /api/ping failed. Cleaning up stale DiscreteMath server.py ...
    powershell -NoProfile -Command "$port = %PORT%; $pids = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique); $procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -match 'server\.py' -and (($pids -contains $_.ProcessId) -or ($_.CommandLine -match ('--port\s+' + $port + '\b'))) }; foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>nul
    timeout /t 1 /nobreak >nul 2>nul
)

echo [%APP_TAG%] Starting local server on %URL% using %PY_CMD% ...
start "%APP_TAG% Server (%PORT%)" /min %PY_CMD% -B server.py --host %HOST% --port %PORT% --device pc

:: Wait up to ~8 seconds for /api/ping readiness
set /a WAIT_COUNT=0
:wait_loop
call :check_ping
if not errorlevel 1 goto open_browser
set /a WAIT_COUNT+=1
if !WAIT_COUNT! GEQ 32 goto start_failed
%PY_CMD% -B -c "import time; time.sleep(0.25)" >nul 2>nul
goto wait_loop

:open_browser
echo [%APP_TAG%] Server is ready. Opening %URL% ...
start "" "%URL%"
popd >nul 2>nul
exit /b 0

:start_failed
echo [%APP_TAG%] Error: Server did not respond on %URL% within 8 seconds.
echo Running server.py in foreground to show diagnostic error:
%PY_CMD% -B server.py --host %HOST% --port %PORT% --device pc
popd >nul 2>nul
pause
exit /b 1

:find_python
for %%P in (python "py -3") do (
    %%~P -B -c "import sys; sys.exit(0 if sys.version_info[0]>=3 else 1)" >nul 2>nul
    if not errorlevel 1 (
        set "PY_CMD=%%~P"
        exit /b 0
    )
)
for %%D in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniconda3\python.exe" "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" "%LOCALAPPDATA%\Programs\Python\Python310\python.exe") do (
    if exist %%D (
        %%D -B -c "import sys; sys.exit(0 if sys.version_info[0]>=3 else 1)" >nul 2>nul
        if not errorlevel 1 (
            set "PY_CMD=%%D"
            exit /b 0
        )
    )
)
exit /b 1

:check_ping
%PY_CMD% -B -c "import http.client,json,sys; c=http.client.HTTPConnection('%HOST%',%PORT%,timeout=1.2); c.request('GET','/api/ping'); r=c.getresponse(); d=json.loads(r.read().decode('utf-8')); sys.exit(0 if r.status==200 and d.get('ok') is True and d.get('course')=='discrete' else 1)" >nul 2>nul
exit /b !ERRORLEVEL!
