@echo off
rem HRM Web App - double-click de chay tai http://localhost:3001
title HRM Web App
cd /d "%~dp0"
set "PORT=3001"
set "URL=http://localhost:%PORT%"
rem Hien tai khoan chay thu o trang dang nhap (chi nhung tai khoan chua doi mat khau mau).
rem XOA dong "set DEMO_ACCOUNTS" ben duoi khi cho nguoi that dung.
set "DEMO_ACCOUNTS=1"
if exist smtp.local.bat call smtp.local.bat

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua cai Node.js. Tai ban 22.13 tro len tai https://nodejs.org
  goto :fail
)

rem Server da chay san thi chi mo trinh duyet
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo Server dang chay san tai %URL%
  if not defined NO_BROWSER start "" "%URL%"
  timeout /t 3 >nul 2>nul
  exit /b 0
)

if not exist node_modules (
  echo Dang cai thu vien lan dau...
  call npm install
  if errorlevel 1 goto :fail
)

echo Dang build giao dien...
call npm run build
if errorlevel 1 goto :fail

rem Mo trinh duyet khi server da san sang (cho toi da 30 giay)
if not defined NO_BROWSER start "" /b powershell -NoProfile -Command "foreach($i in 1..60){try{(New-Object Net.Sockets.TcpClient('localhost',%PORT%)).Close(); Start-Process '%URL%'; break}catch{Start-Sleep -Milliseconds 500}}"

echo.
echo   HRM dang chay tai %URL%
echo   Dong cua so nay (hoac bam Ctrl+C) de tat server.
echo.
call npm start
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo Khong khoi dong duoc. Xem thong bao loi phia tren.
pause
exit /b 1
