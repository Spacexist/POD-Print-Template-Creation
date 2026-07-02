@echo off
setlocal
cd /d "%~dp0"

set "POD_PORT=8088"
set "POD_URL=http://127.0.0.1:%POD_PORT%/index.html"

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$port = %POD_PORT%; $root = '%~dp0';" ^
  "$listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue;" ^
  "if (-not $listening) {" ^
  "  Start-Process -FilePath 'python' -ArgumentList @('-m','http.server',$port,'--directory',$root) -WorkingDirectory $root -WindowStyle Hidden;" ^
  "  Start-Sleep -Milliseconds 900;" ^
  "}" ^
  "Start-Process '%POD_URL%'"

endlocal
