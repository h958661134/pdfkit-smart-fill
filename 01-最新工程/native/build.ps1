param([string]$Zig = 'zig.exe')
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
if (!(Get-Command $Zig -ErrorAction SilentlyContinue) -and (Test-Path "$env:TEMP/pdfkit-cxx-tools/ziglang/zig.exe")) {
  $Zig = "$env:TEMP/pdfkit-cxx-tools/ziglang/zig.exe"
}
$body = (Get-ChildItem -File -Path *.cpp,*.inc | ForEach-Object {Get-Content -Raw -Encoding utf8 -LiteralPath $_.FullName}) -join " "
$names = [regex]::Matches($body,'\b(FPDF[A-Za-z0-9_]*|FORM_[A-Za-z0-9_]+)\(') | ForEach-Object {$_.Groups[1].Value} | Sort-Object -Unique
$names | ForEach-Object {"PDFKIT_BIND($_)"} | Set-Content -Encoding ascii imports.h
& $Zig c++ -std=c++17 -O2 -g0 -Iinclude -Ithird_party -DPDFKIT_DLL main.cpp -o pdfkit.exe
if($LASTEXITCODE -ne 0){throw 'C++ build failed'}

} finally { Pop-Location }
