# Captures d'écran d'une vidéo YouTube aux secondes demandées (emplacements des collectibles).
# yt-dlp télécharge la vidéo (720p, gardée 1 jour), ffmpeg y lit une seule image par moment.
# Usage : captures-video.ps1 -Video <id YouTube> -Temps "28,45,70" -Dossier <dossier de sortie>
# -Verifier : only checks that yt-dlp and ffmpeg are installed (error if not).
param([string]$Video, [string]$Temps, [string]$Dossier, [switch]$Verifier)
$ErrorActionPreference = 'Stop'

$bin = Join-Path $PSScriptRoot 'bin'
function Find-Exe([string]$name, [string[]]$more) {
    $mine = Join-Path $bin "$name.exe"
    if (Test-Path $mine) { return $mine }
    $c = Get-Command $name -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    foreach ($p in $more) { $f = Get-ChildItem $p -ErrorAction SilentlyContinue | Select-Object -First 1; if ($f) { return $f.FullName } }
    throw "$name introuvable"
}
$yt = Find-Exe 'yt-dlp' @("$env:LOCALAPPDATA\Microsoft\WinGet\Links\yt-dlp.exe", "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\yt-dlp.yt-dlp*\yt-dlp.exe", "$env:LOCALAPPDATA\Programs\Python\Python3*\Scripts\yt-dlp.exe", "$env:APPDATA\Python\Python3*\Scripts\yt-dlp.exe")
$ff = Find-Exe 'ffmpeg' @("$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*\ffmpeg-*\bin\ffmpeg.exe", "$env:LOCALAPPDATA\Microsoft\WinGet\Links\ffmpeg.exe")
if ($Verifier) { return }
if ($Video -notmatch '^[\w-]{11}$') { throw 'id de vidéo invalide' }
# YouTube changes often: the yt-dlp installed with the app updates itself every 2 weeks
if ($yt -like "$bin\*" -and ((Get-Date) - (Get-Item $yt).LastWriteTime).TotalDays -gt 14) { try { & $yt -U 2>$null | Out-Null; (Get-Item $yt).LastWriteTime = Get-Date } catch {} }

New-Item -ItemType Directory -Force $Dossier | Out-Null
# YouTube now answers 403 when ffmpeg reads the yt-dlp -g stream address: the video is downloaded once
# (720p max, video only) next to the frames, kept 1 day for the next requests, then deleted
$parent = Split-Path $Dossier -Parent
Get-ChildItem $parent -Filter 'video.*' -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { ((Get-Date) - $_.LastWriteTime).TotalHours -gt 24 } | Remove-Item -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $Dossier 'flux.txt') -ErrorAction SilentlyContinue
$todo = @($Temps -split ',' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ } | Where-Object { -not (Test-Path (Join-Path $Dossier "$_.jpg")) })
$src = Get-ChildItem $Dossier -Filter 'video.*' -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -notin '.part', '.ytdl' } | Select-Object -First 1
if ($todo.Count -and -not $src) {
    & $yt --no-warnings --no-playlist -q --ffmpeg-location (Split-Path $ff) -f 'bv*[height<=720][ext=mp4]/bv*[height<=720]/b[height<=720]/b' -o (Join-Path $Dossier 'video.%(ext)s') "https://www.youtube.com/watch?v=$Video" 2>$null | Out-Null
    $src = Get-ChildItem $Dossier -Filter 'video.*' -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -notin '.part', '.ytdl' } | Select-Object -First 1
    if (-not $src) { throw 'YouTube ne donne pas la vidéo (yt-dlp à mettre à jour ?)' }
}
foreach ($t in ($Temps -split ',' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ })) {
    $out = Join-Path $Dossier "$t.jpg"
    if (Test-Path $out) { "ok $t"; continue }
    & $ff -hide_banner -loglevel error -ss $t -i $src.FullName -frames:v 1 -vf 'scale=960:-2' -q:v 4 -y $out 2>$null
    if (Test-Path $out) { "ok $t" } else { "ko $t" }
}
