@echo off
setlocal
cd /d "%~dp0"

set "POD_ROOT=%~dp0"
set "POD_PORT=8088"
set "POD_URL=http://127.0.0.1:%POD_PORT%/"

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$port = [int]$env:POD_PORT; $root = $env:POD_ROOT; $url = $env:POD_URL;" ^
  "function Test-PodPort { $client = New-Object Net.Sockets.TcpClient; try { $client.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $client.Close() } }" ^
  "if (-not (Test-PodPort)) {" ^
  "  $server = Join-Path $root 'local-server.ps1';" ^
  "  $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe';" ^
  "  $serverArgs = @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',('\"{0}\"' -f $server),'-Port',$port);" ^
  "  Start-Process -FilePath $powershell -ArgumentList $serverArgs -WorkingDirectory $root -WindowStyle Hidden;" ^
  "  for ($i = 0; $i -lt 40 -and -not (Test-PodPort); $i++) { Start-Sleep -Milliseconds 100 }" ^
  "}" ^
  "if (-not (Test-PodPort)) { Write-Error 'Local server failed to start.'; exit 1 }" ^
  "Start-Process $url"

if errorlevel 1 (
  echo.
  echo Local server failed to start.
  pause
  exit /b 1
)

endlocal
