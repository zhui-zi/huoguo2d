param(
    [Parameter(Mandatory)]
    [ValidateScript({ Test-Path -LiteralPath $_ -PathType Leaf })]
    [string]$PromptFile
)

$ErrorActionPreference = 'Stop'
$prompt = Get-Content -LiteralPath $PromptFile -Encoding utf8 -Raw
if ([string]::IsNullOrWhiteSpace($prompt)) { throw 'An authoring brief is required.' }

$key = $env:GEMINI_API_KEY
if (-not $key -and $IsWindows) {
    $path = Join-Path $env:LOCALAPPDATA 'huoguo2d/gemini.dpapi'
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        $protected = Get-Content -LiteralPath $path | ConvertTo-SecureString
        $key = [System.Net.NetworkCredential]::new('', $protected).Password
    }
}
if (-not $key) { throw 'Set GEMINI_API_KEY in this process or use the Windows project credential.' }

$model = 'gemini-helium'
$body = @{
    contents = @(@{ parts = @(@{ text = $prompt }) })
    generationConfig = @{ responseMimeType = 'application/json' }
} | ConvertTo-Json -Depth 8 -Compress

try {
    $response = Invoke-RestMethod -Method Post -Uri "https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent" -Headers @{ 'x-goog-api-key' = $key } -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' -TimeoutSec 240
} catch {
    throw "Gemini request failed ($($_.Exception.Response.StatusCode))."
} finally {
    $key = $null
}
$answer = ($response.candidates[0].content.parts | Where-Object { -not $_.thought }).text -join ''
if (-not $answer -or -not ($answer | Test-Json -ErrorAction SilentlyContinue)) { throw 'The model returned no valid JSON.' }
Write-Output $answer
