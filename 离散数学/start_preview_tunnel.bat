@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "APP_TAG=DiscreteMath"
set "HOST=127.0.0.1"
set "PORT=8778"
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

:: Security Gate (P1-7): Verify whether dedicated preview port 8778 already serves discrete + preview_readonly
call :check_ping
if not errorlevel 1 goto server_ready

:: If port 8778 is ALREADY occupied by ANY writable instance, other course, or unknown process, ABORT immediately!
call :is_port_listening
if not errorlevel 1 (
    echo [%APP_TAG% Preview] SECURITY ABORT: Port %PORT% is already occupied by a non-readonly, wrong-course, or unknown process!
    echo [%APP_TAG% Preview] Refusing to open a public tunnel to an unverified or writable server.
    echo [%APP_TAG% Preview] Please stop whatever is listening on %HOST%:%PORT% and retry.
    popd >nul 2>nul
    pause
    exit /b 1
)

echo [%APP_TAG% Preview] Starting isolated READ-ONLY preview server on %LOCAL_URL%/ ...
start "%APP_TAG% Preview Readonly (%PORT%)" /min %PY_CMD% -B server.py --host %HOST% --port %PORT% --preview-readonly

set /a WAIT_COUNT=0
:wait_server
call :check_ping
if not errorlevel 1 goto server_ready
set /a WAIT_COUNT+=1
if !WAIT_COUNT! GEQ 32 (
    echo [%APP_TAG% Preview] Error: Read-only preview server failed to verify on %LOCAL_URL%/ ^(requires course=discrete and mode=preview_readonly^).
    echo [%APP_TAG% Preview] Aborting without opening tunnel.
    popd >nul 2>nul
    pause
    exit /b 1
)
%PY_CMD% -B -c "import time; time.sleep(0.25)" >nul 2>nul
goto wait_server

:server_ready
:: Final mandatory positive verification immediately before opening any public tunnel
call :check_ping
if errorlevel 1 (
    echo [%APP_TAG% Preview] SECURITY ABORT: Final pre-tunnel verification failed ^(course=discrete, mode=preview_readonly required^).
    popd >nul 2>nul
    pause
    exit /b 1
)

echo [%APP_TAG% Preview] Verified READ-ONLY discrete preview server at %LOCAL_URL%/ ^(private progress and /sync/* blocked with HTTP 403^)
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

:is_port_listening
%PY_CMD% -B -c "import socket,sys; s=socket.socket(); s.settimeout(0.4); rc=s.connect_ex(('%HOST%',%PORT%)); s.close(); sys.exit(0 if rc==0 else 1)" >nul 2>nul
exit /b !ERRORLEVEL!

:check_ping
%PY_CMD% -B -c "import http.client,json,sys; c=http.client.HTTPConnection('%HOST%',%PORT%,timeout=1.2); c.request('GET','/api/ping'); r=c.getresponse(); d=json.loads(r.read().decode('utf-8')); sys.exit(0 if r.status==200 and d.get('ok') is True and d.get('course')=='discrete' and d.get('mode')=='preview_readonly' else 1)" >nul 2>nul
exit /b !ERRORLEVEL!
