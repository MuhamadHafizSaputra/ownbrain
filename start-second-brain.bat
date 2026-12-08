@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

set "PORT=4747"
if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
        if /i "%%~A"=="PORT" set "PORT=%%~B"
    )
)

set "BASE_URL=http://127.0.0.1:%PORT%"
set "HEALTH_URL=%BASE_URL%/api/system/info"

echo Checking Second Brain server at %BASE_URL%...
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%HEALTH_URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel% equ 0 (
    echo Second Brain server is already running.
    goto :open_browser
)

if not exist "apps\server\dist\index.js" (
    echo Build output not found. Running npm run build...
    call npm run build
    if errorlevel 1 (
        echo Failed to build Second Brain.
        pause
        exit /b 1
    )
)

echo Starting Second Brain server...
start "Second Brain Server" /min cmd /c "npm start"

echo Waiting for server to respond at %HEALTH_URL%...
set /a ATTEMPTS=0
:wait_loop
set /a ATTEMPTS+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%HEALTH_URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel% equ 0 goto :open_browser

if %ATTEMPTS% geq 30 (
    echo Server did not respond within 30 seconds. Check the minimized "Second Brain Server" window for logs.
    pause
    exit /b 1
)

powershell -NoProfile -Command "Start-Sleep -Milliseconds 1000"
goto :wait_loop

:open_browser
echo Opening Second Brain app window...

set "BROWSER_EXE="
for %%P in (
    "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
    "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
    "%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
    "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
    "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
    "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do (
    if not defined BROWSER_EXE if exist %%P set "BROWSER_EXE=%%~P"
)

if defined BROWSER_EXE (
    start "" "%BROWSER_EXE%" --app=%BASE_URL%
) else (
    where msedge >nul 2>&1
    if !errorlevel! equ 0 (
        start "" msedge --app=%BASE_URL%
    ) else (
        where chrome >nul 2>&1
        if !errorlevel! equ 0 (
            start "" chrome --app=%BASE_URL%
        ) else (
            start "" "%BASE_URL%"
        )
    )
)

endlocal
