param(
    [int]$Port = 8088
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\', '/')
$rootPrefix = $root + [IO.Path]::DirectorySeparatorChar
$utf8 = New-Object Text.UTF8Encoding($false)
$headerEncoding = [Text.Encoding]::ASCII

function Get-ContentType {
    param([string]$Path)

    switch ([IO.Path]::GetExtension($Path).ToLowerInvariant()) {
        '.html' { 'text/html; charset=utf-8' }
        '.htm'  { 'text/html; charset=utf-8' }
        '.css'  { 'text/css; charset=utf-8' }
        '.js'   { 'text/javascript; charset=utf-8' }
        '.json' { 'application/json; charset=utf-8' }
        '.svg'  { 'image/svg+xml' }
        '.png'  { 'image/png' }
        '.jpg'  { 'image/jpeg' }
        '.jpeg' { 'image/jpeg' }
        '.gif'  { 'image/gif' }
        '.webp' { 'image/webp' }
        '.ico'  { 'image/x-icon' }
        '.woff' { 'font/woff' }
        '.woff2' { 'font/woff2' }
        '.ttf'  { 'font/ttf' }
        '.wasm' { 'application/wasm' }
        default { 'application/octet-stream' }
    }
}

function Send-Response {
    param(
        [IO.Stream]$Stream,
        [int]$StatusCode,
        [string]$Reason,
        [string]$ContentType,
        [byte[]]$Body,
        [bool]$HeadOnly = $false
    )

    $header = "HTTP/1.1 $StatusCode $Reason`r`n" +
              "Content-Type: $ContentType`r`n" +
              "Content-Length: $($Body.Length)`r`n" +
              "Cache-Control: no-cache`r`n" +
              "Connection: close`r`n`r`n"
    $headerBytes = $headerEncoding.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if (-not $HeadOnly -and $Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
    $Stream.Flush()
}

$listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)

try {
    $listener.Start()

    while ($true) {
        $client = $listener.AcceptTcpClient()
        $stream = $null
        $reader = $null

        try {
            $client.ReceiveTimeout = 5000
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $reader = New-Object IO.StreamReader($stream, $headerEncoding, $false, 1024, $true)
            $requestLine = $reader.ReadLine()

            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }

            while ($true) {
                $line = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($line)) {
                    break
                }
            }

            $parts = $requestLine.Split(' ')
            if ($parts.Length -lt 2 -or ($parts[0] -ne 'GET' -and $parts[0] -ne 'HEAD')) {
                $body = $utf8.GetBytes('Method not allowed')
                Send-Response $stream 405 'Method Not Allowed' 'text/plain; charset=utf-8' $body
                continue
            }

            $requestUri = New-Object Uri(('http://127.0.0.1:{0}{1}' -f $Port, $parts[1]))
            $relativePath = [Uri]::UnescapeDataString($requestUri.AbsolutePath).TrimStart('/').Replace('/', '\')
            if ([string]::IsNullOrWhiteSpace($relativePath)) {
                $relativePath = 'index.html'
            }

            $filePath = [IO.Path]::GetFullPath((Join-Path $root $relativePath))
            if (-not $filePath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                $body = $utf8.GetBytes('Forbidden')
                Send-Response $stream 403 'Forbidden' 'text/plain; charset=utf-8' $body ($parts[0] -eq 'HEAD')
                continue
            }

            if ([IO.Directory]::Exists($filePath)) {
                $filePath = Join-Path $filePath 'index.html'
            }

            if (-not [IO.File]::Exists($filePath)) {
                $body = $utf8.GetBytes('Not found')
                Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' $body ($parts[0] -eq 'HEAD')
                continue
            }

            $body = [IO.File]::ReadAllBytes($filePath)
            Send-Response $stream 200 'OK' (Get-ContentType $filePath) $body ($parts[0] -eq 'HEAD')
        }
        catch {
            try {
                $body = $utf8.GetBytes('Internal server error')
                Send-Response $stream 500 'Internal Server Error' 'text/plain; charset=utf-8' $body
            }
            catch {
            }
        }
        finally {
            if ($reader) {
                $reader.Dispose()
            }
            if ($stream) {
                $stream.Dispose()
            }
            $client.Close()
        }
    }
}
finally {
    $listener.Stop()
}
