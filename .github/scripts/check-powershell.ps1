# Checks the app's PowerShell scripts the way the players run them: Windows PowerShell 5.1.
# 1. every script parses (a syntax error would stop the app before any window opens);
# 2. every script is UTF-8 with BOM (without it, PowerShell 5.1 reads accents and the
#    middle dot of the mini window title in the ANSI code page);
# 3. PSScriptAnalyzer: errors fail the job, warnings are listed for information.
# Usage: powershell -NoProfile -File .github/scripts/check-powershell.ps1 [-AnalyzerPath <folder holding PSScriptAnalyzer>]
param([string]$AnalyzerPath = '')
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$files = @(Get-ChildItem -Path (Join-Path $root 'appli') -Recurse -Filter '*.ps1' | Sort-Object FullName)
$failed = 0

foreach ($f in $files) {
    $rel = $f.FullName.Substring($root.Path.Length + 1)
    $bytes = [IO.File]::ReadAllBytes($f.FullName)
    if ($bytes.Length -lt 3 -or $bytes[0] -ne 0xEF -or $bytes[1] -ne 0xBB -or $bytes[2] -ne 0xBF) {
        Write-Host "error: $rel is not saved as UTF-8 with BOM"
        $failed++
    }
    $tokens = $null; $parseErrors = $null
    [void][System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$tokens, [ref]$parseErrors)
    foreach ($e in $parseErrors) {
        Write-Host ("error: {0}:{1}: {2}" -f $rel, $e.Extent.StartLineNumber, $e.Message)
        $failed++
    }
}

if ($AnalyzerPath) { $env:PSModulePath = $AnalyzerPath + [IO.Path]::PathSeparator + $env:PSModulePath }
if (-not (Get-Module -ListAvailable PSScriptAnalyzer)) {
    Write-Host 'PSScriptAnalyzer missing: installing it for this user'
    Install-Module PSScriptAnalyzer -Scope CurrentUser -Force -SkipPublisherCheck
}
Import-Module PSScriptAnalyzer
# The app is a set of scripts started by the user, not a module: these rules target module authors.
$exclude = @('PSAvoidUsingWriteHost', 'PSAvoidUsingPositionalParameters', 'PSUseShouldProcessForStateChangingFunctions', 'PSUseSingularNouns', 'PSUseApprovedVerbs')
$warnings = 0
foreach ($f in $files) {
    $rel = $f.FullName.Substring($root.Path.Length + 1)
    foreach ($r in Invoke-ScriptAnalyzer -Path $f.FullName -ExcludeRule $exclude) {
        $line = '{0}:{1}: [{2}] {3}' -f $rel, $r.Line, $r.RuleName, $r.Message
        if ($r.Severity -eq 'Error' -or $r.Severity -eq 'ParseError') { Write-Host "error: $line"; $failed++ }
        else { Write-Host "warning: $line"; $warnings++ }
    }
}

Write-Host ("{0} script(s) checked, {1} error(s), {2} warning(s)" -f $files.Count, $failed, $warnings)
if ($failed) { exit 1 }
