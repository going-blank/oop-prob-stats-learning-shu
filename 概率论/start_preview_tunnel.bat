@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "APP_TAG=ProbStat"
set "HOST=127.0.0.1"
set "PORT=8766"
set "LOCAL_URL=http://%HOST%:%PORT%"
set "PYTHONDONTWRITEBYTECODE=1"

:: Switch into script directory BEFORE changing codepage so Chinese paths never break
pushd "%~dp0" >nul 2>nul
if errorlevel 1 (
    echo [%APP_TAG% Preview] Error: Failed to enter directory "%~dp0"
    pause
    exit /b 1
)

chcp 65001 >nul 2>nul

:: Clear proxy env vars in this session to avoid colliding with local HTTP proxy (e.g. 127.0.0.1:7897)
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "ALL_PROXY="
set "NO_PROXY=*"

:: Locate Python 3
set "PY_CMD="
call :find_python
if not defined PY_CMD (
    echo [%APP_TAG% Preview] Error: Working Python 3 not found.
    popd >nul 2>nul
    pause
    exit /b 1
)

:: Ensure local server.py is healthy on 127.0.0.1:8766
call :check_ping
if errorlevel 1 (
    netstat -ano -p TCP | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
    if not errorlevel 1 (
        echo [%APP_TAG% Preview] Port %PORT% is occupied but /api/ping failed. Cleaning up stale server.py ...
        powershell -NoProfile -Command "$port = %PORT%; $pids = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique); $procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -match 'server\.py' -and (($pids -contains $_.ProcessId) -or ($_.CommandLine -match ('--port\s+' + $port + '\b'))) }; foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>nul
        timeout /t 1 /nobreak >nul 2>nul
    )
    echo [%APP_TAG% Preview] Starting local server on %LOCAL_URL%/ ...
    start "%APP_TAG% Server (%PORT%)" /min %PY_CMD% server.py --host %HOST% --port %PORT% --device pc
    set /a WAIT_COUNT=0
    :wait_server
    call :check_ping
    if not errorlevel 1 goto server_ready
    set /a WAIT_COUNT+=1
    if !WAIT_COUNT! GEQ 32 (
        echo [%APP_TAG% Preview] Error: server.py failed to start on %LOCAL_URL%/
        popd >nul 2>nul
        pause
        exit /b 1
    )
    %PY_CMD% -c "import time; time.sleep(0.25)" >nul 2>nul
    goto wait_server
)

:server_ready
echo [%APP_TAG% Preview] Local server is ready at %LOCAL_URL%/
echo.

:: Locate cloudflared.exe
set "CF_CMD="
for %%C in ("cloudflared.exe" "C:\Program Files (x86)\cloudflared\cloudflared.exe" "C:\Program Files\cloudflared\cloudflared.exe") do (
    if not defined CF_CMD (
        if exist %%~C (
            set "CF_CMD=%%~C"
        ) else (
            where %%~C >nul 2>nul
            if not errorlevel 1 set "CF_CMD=%%~C"
        )
    )
)

if defined CF_CMD (
    echo [%APP_TAG% Preview] Launching Cloudflare Tunnel ^(HTTP/2, auto-retry on 429^)...
    echo [%APP_TAG% Preview] Open the https://*.trycloudflare.com URL below on your tablet:
    echo.
    for /L %%I in (1,1,3) do (
        "%CF_CMD%" tunnel --url "%LOCAL_URL%" --protocol http2
        if not errorlevel 1 goto done
        echo.
        echo [%APP_TAG% Preview] Cloudflare Tunnel exited ^(attempt %%I/3^). Retrying in 3s...
        timeout /t 3 /nobreak >nul 2>nul
    )
    echo.
    echo [%APP_TAG% Preview] Cloudflare Tunnel failed after 3 attempts ^(likely 429 rate-limit^).
    echo [%APP_TAG% Preview] Falling back to OpenSSH localhost.run tunnel...
    echo.
) else (
    echo [%APP_TAG% Preview] cloudflared not found. Falling back to OpenSSH localhost.run...
    echo.
)

:: Fallback: built-in Windows OpenSSH -> localhost.run
where ssh >nul 2>nul
if errorlevel 1 (
    echo [%APP_TAG% Preview] Error: Neither cloudflared nor ssh was found.
    popd >nul 2>nul
    pause
    exit /b 1
)

echo [%APP_TAG% Preview] Open the https://*.lhr.life URL below on your tablet:
echo.
ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:%HOST%:%PORT% nokey@localhost.run

:done
popd >nul 2>nul
pause
exit /b 0

:find_python
for %%P in (python "py -3") do (
    %%~P -c "import sys; sys.exit(0 if sys.version_info[0]>=3 else 1)" >nul 2>nul
    if not errorlevel 1 (
        set "PY_CMD=%%~P"
        exit /b 0
    )
)
for %%D in ("%USERPROFILE%\anaconda3\python.exe" "%USERPROFILE%\miniconda3\python.exe" "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" "%LOCALAPPDATA%\Programs\Python\Python310\python.exe") do (
    if exist %%D (
        %%D -c "import sys; sys.exit(0 if sys.version_info[0]>=3 else 1)" >nul 2>nul
        if not errorlevel 1 (
            set "PY_CMD=%%D"
            exit /b 0
        )
    )
)
exit /b 1

:check_ping
%PY_CMD% -c "import http.client,json,sys; c=http.client.HTTPConnection('%HOST%',%PORT%,timeout=1.2); c.request('GET','/api/ping'); r=c.getresponse(); d=json.loads(r.read().decode('utf-8')); sys.exit(0 if r.status==200 and d.get('ok') is True else 1)" >nul 2>nul
exit /b !ERRORLEVEL!
