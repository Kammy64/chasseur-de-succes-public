# Chasseur de Succès : petit serveur sur ce PC, ouvert dans le navigateur.
# Lancer avec « Chasseur de Succès.vbs ». Il s'arrête tout seul 10 min après la fermeture de la fenêtre.
# -Veille (lancé au démarrage de Windows par « veille.vbs ») : reste allumé, et ouvre la mini-fenêtre quand un jeu qui a un guide démarre.
# Il lit Steam, YouTube, les pages de guides et Google Traduction ; les guides sont dans le dossier « guides » à côté de ce fichier.
param([switch]$SansFenetre, [switch]$Veille)
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Guides = Join-Path $Root 'guides'
$Cache = Join-Path $Root 'cache\local'
New-Item -ItemType Directory -Force $Guides, $Cache | Out-Null
# pictures not shown for 30 days are removed (showing one refreshes its date, see /api/img), also those of cache\ itself
try {
    $limite = (Get-Date).AddDays(-30)
    Get-ChildItem $Cache, (Join-Path $Root 'cache') -Filter '*.img' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -lt $limite } | Remove-Item -Force -ErrorAction SilentlyContinue
} catch {}
$Ports = 8777..8786   # the first free one is used
$Url = $null
$Utf8 = New-Object System.Text.UTF8Encoding($false)

Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;
public class ChasseurWin {
    delegate bool P(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
    [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    // Visible browser window whose title starts with one of the `|`-separated prefixes (main window "Chasseur de Succ", mini "Chasseur · En jeu").
    // While loading, Chrome titles it after the address ("localhost_/mini"): the server is busy waiting here, so the page can't load yet.
    public static IntPtr Find(string prefix) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h)) return true;
            var s = new StringBuilder(256); GetWindowText(h, s, 256);
            var title = s.ToString(); bool ok = false;
            foreach (var p in prefix.Split('|')) if (title.StartsWith(p)) ok = true;
            if (!ok) return true;
            uint pid; GetWindowThreadProcessId(h, out pid);
            try { var n = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.ToLower(); if (n == "chrome" || n == "msedge") { found = h; return false; } } catch {}
            return true;
        }, IntPtr.Zero);
        return found;
    }
    public static IntPtr Find() { return Find("Chasseur de Succ"); }
    public static bool Focus() {
        var h = Find(); if (h == IntPtr.Zero) return false;
        if (IsIconic(h)) ShowWindow(h, 9);
        SetForegroundWindow(h); return true;
    }
    // always on top, at x,y with size w,hh
    public static void Pin(IntPtr h, int x, int y, int w, int hh, bool top) { SetWindowPos(h, new IntPtr(top ? -1 : 0), x, y, w, hh, 0x0040); }
    public static void Close(IntPtr h) { PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
}
// Steam's local achievement cache (appcache\stats\*.bin, binary KeyValues): unlocked api names (lower case) -> unlock time
public class ChasseurKV {
    static object Obj(byte[] b, ref int i, int depth) {
        var o = new System.Collections.Generic.Dictionary<string, object>();
        while (i < b.Length) {
            int t = b[i++];
            if (t == 8 || t == 11) return o;
            string k = Str(b, ref i);
            if (t == 0) o[k] = depth > 30 ? new System.Collections.Generic.Dictionary<string, object>() : Obj(b, ref i, depth + 1);
            else if (t == 1) o[k] = Str(b, ref i);
            else if (t == 2 || t == 4 || t == 6) { o[k] = (long)BitConverter.ToInt32(b, i); i += 4; }
            else if (t == 3) { o[k] = (double)BitConverter.ToSingle(b, i); i += 4; }
            else if (t == 7 || t == 10) { o[k] = BitConverter.ToInt64(b, i); i += 8; }
            else throw new Exception("format inconnu");
        }
        return o;
    }
    static string Str(byte[] b, ref int i) { int e = Array.IndexOf(b, (byte)0, i); if (e < 0) e = b.Length; var s = Encoding.UTF8.GetString(b, i, e - i); i = e + 1; return s; }
    static System.Collections.Generic.Dictionary<string, object> D(object o, string k) {
        var d = o as System.Collections.Generic.Dictionary<string, object>; object v;
        return d != null && d.TryGetValue(k, out v) ? v as System.Collections.Generic.Dictionary<string, object> : null;
    }
    public static System.Collections.Generic.Dictionary<string, long> Done(string schemaPath, string userPath, string appid) {
        var res = new System.Collections.Generic.Dictionary<string, long>();
        if (!System.IO.File.Exists(schemaPath) || !System.IO.File.Exists(userPath)) return res;
        int i = 0; var sb = System.IO.File.ReadAllBytes(schemaPath); var schema = D(D(Obj(sb, ref i, 0), appid), "stats");
        i = 0; var ub = System.IO.File.ReadAllBytes(userPath); var user = D(Obj(ub, ref i, 0), "cache");
        if (schema == null || user == null) return res;
        foreach (var kv in schema) {
            var bits = D(kv.Value, "bits"); var u = D(user, kv.Key);
            if (bits == null || u == null || !u.ContainsKey("data")) continue;
            long data = Convert.ToInt64(u["data"]) & 0xFFFFFFFFL; var times = D(u, "AchievementTimes");
            foreach (var bk in bits) {
                int n; if (!int.TryParse(bk.Key, out n) || ((data >> n) & 1) == 0) continue;
                var a = bk.Value as System.Collections.Generic.Dictionary<string, object>; object nm;
                if (a == null || !a.TryGetValue("name", out nm) || nm == null) continue;
                object tm; long when = times != null && times.TryGetValue(bk.Key, out tm) ? Convert.ToInt64(tm) : 0;
                res[nm.ToString().ToLower()] = when;
            }
        }
        return res;
    }
}
"@

# One launch at a time: a double click or two quick clicks must not open two windows
$Mutex = New-Object System.Threading.Mutex($false, 'Local\ChasseurDeSucces-lancement')
try { $null = $Mutex.WaitOne(20000) } catch [System.Threading.AbandonedMutexException] {}

function Get-Browser {
    # Chrome or Edge in app mode looks like a real app (no tabs)
    @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}
function Open-Window {
    # Already open: bring it to the front instead of opening a second one
    if ([ChasseurWin]::Focus()) { return }
    $app = Get-Browser
    if ($app) {
        Start-Process $app "--app=$Url --window-size=1400,900"
        # keep the launch lock until the window shows, so a second click finds it
        for ($i = 0; $i -lt 40 -and -not [ChasseurWin]::Find("Chasseur de Succ|localhost_/").ToInt64(); $i++) { Start-Sleep -Milliseconds 250 }
    } else { Start-Process $Url }
}

# In-game mini window: on a side screen (not the game's), always on top; on a single screen, top right without "on top"
function Open-Mini([int]$appid) {
    $h = [ChasseurWin]::Find('Chasseur · En jeu')
    if ($h.ToInt64()) { [ChasseurWin]::Close($h); Start-Sleep -Milliseconds 600 }
    $app = Get-Browser
    if (-not $app) { return }
    Add-Type -AssemblyName System.Windows.Forms
    $prim = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $side = [System.Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary -and $_.Bounds.Top -lt $prim.Bottom -and $_.Bounds.Bottom -gt $prim.Top } | Select-Object -First 1
    $wa = if ($side) { $side.WorkingArea } else { [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea }
    $w = 400; $hh = 700; $x = $wa.Right - $w - 16; $y = $wa.Top + 16
    Start-Process $app "--app=${Url}mini?appid=$appid --window-size=$w,$hh --window-position=$x,$y"
    for ($i = 0; $i -lt 40; $i++) {
        $h = [ChasseurWin]::Find('Chasseur · En jeu|localhost_/mini')
        if ($h.ToInt64()) { [ChasseurWin]::Pin($h, $x, $y, $w, $hh, [bool]$side); break }
        Start-Sleep -Milliseconds 250
    }
}
function Close-Mini {
    $h = [ChasseurWin]::Find('Chasseur · En jeu')
    if ($h.ToInt64()) { [ChasseurWin]::Close($h) }
}
# A Steam game starts: mini window if it has a guide; it stops: mini window closed
$LastGame = -1
function Watch-Game {
    $v = (Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name RunningAppID -ErrorAction SilentlyContinue).RunningAppID
    $id = [int]$v
    if ($script:LastGame -lt 0) { $script:LastGame = $id; return }   # first look: a game already running doesn't count as a start
    if ($id -eq $script:LastGame) { return }
    if ($script:LastGame -gt 0) { Close-Mini }
    # « mini-manuelle.txt » à côté du serveur : pas d'ouverture auto, seulement le bouton « 🎮 Mini-fenêtre en jeu »
    if ($id -gt 0 -and (Test-Path (Join-Path $Guides "a$id.json")) -and -not (Test-Path (Join-Path $Root 'mini-manuelle.txt'))) { Open-Mini $id }
    $script:LastGame = $id
}
$Overlay = '{}'
$OverlayPageAt = [DateTime]::MinValue   # last time an open page sent the counter itself
$OverlayFeed = @{ appid = 0; mtime = $null; list = $null; done = $null; dernier = $null }
# No window needed for OBS: every 10 s, if the running game has a guide, the server reads Steam's local cache and
# updates the counter (+ « Succès débloqué ! » for new ones). An open page on that guide does it instead (it also saves the guide).
function Feed-Overlay {
    $id = [int](Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name RunningAppID -ErrorAction SilentlyContinue).RunningAppID
    if ($id -le 0) { $script:OverlayFeed.appid = 0; return }
    if (((Get-Date) - $script:OverlayPageAt).TotalSeconds -lt 40) { $script:OverlayFeed.appid = 0; return }
    $f = Join-Path $Guides "a$id.json"
    if (-not (Test-Path $f)) { return }
    $o = $script:OverlayFeed
    if ($o.appid -ne $id) { $o.appid = $id; $o.mtime = $null; $o.done = $null; $o.dernier = $null }
    $mt = (Get-Item $f).LastWriteTimeUtc
    if ($o.mtime -ne $mt) {
        Add-Type -AssemblyName System.Web.Extensions
        $js = New-Object System.Web.Script.Serialization.JavaScriptSerializer; $js.MaxJsonLength = [int]::MaxValue
        $g = $js.DeserializeObject([IO.File]::ReadAllText($f, $Utf8))
        $o.list = @($g['steamList']); $o.jeu = [string]$g['name']; $o.mtime = $mt
    }
    if (-not $o.list.Count) { return }
    $steam = ((Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name SteamPath -ErrorAction SilentlyContinue).SteamPath) -replace '/', '\'
    $acc = (Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam\ActiveProcess' -Name ActiveUser -ErrorAction SilentlyContinue).ActiveUser
    $loc = @{}
    if ($steam -and $acc) { try { $loc = [ChasseurKV]::Done("$steam\appcache\stats\UserGameStatsSchema_$id.bin", "$steam\appcache\stats\UserGameStats_${acc}_$id.bin", "$id") } catch {} }
    $now = @{}
    foreach ($a in $o.list) { $api = ([string]$a['api']).ToLower(); if ($a['done'] -or $loc.ContainsKey($api)) { $now[$api] = $a } }
    if ($null -ne $o.done) {
        $new = @($now.Keys | Where-Object { -not $o.done.ContainsKey($_) })
        if ($new.Count) { $a = $now[$new[-1]]; $o.dernier = @{ nom = [string]$a['name']; icon = [string]$a['icon']; at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() } }
    }
    $o.done = $now
    $d = @{ appid = $id; jeu = $o.jeu; fait = $now.Count; total = $o.list.Count; dernier = $o.dernier; maj = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
    $script:Overlay = ConvertTo-Json -InputObject $d -Compress -Depth 4
}

# Already running: just open a window
$Busy = @(Get-NetTCPConnection -State Listen -LocalPort $Ports -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalPort -Unique)
foreach ($p in $Busy) {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://localhost:$p/api/hello"
        if ($r.Content -eq 'chasseur-public') { $Url = "http://localhost:$p/"; if (-not $SansFenetre) { Open-Window }; try { $Mutex.ReleaseMutex() } catch {}; exit }
    } catch {}
}

Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName Microsoft.VisualBasic
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$handler = New-Object System.Net.Http.HttpClientHandler
$handler.AutomaticDecompression = [System.Net.DecompressionMethods]::GZip -bor [System.Net.DecompressionMethods]::Deflate
$http = New-Object System.Net.Http.HttpClient($handler)
# pages and pictures asked by the page: redirects are followed by hand (Get-Bytes) so that every hop is checked again
$getHandler = New-Object System.Net.Http.HttpClientHandler
$getHandler.AutomaticDecompression = $handler.AutomaticDecompression
$getHandler.AllowAutoRedirect = $false
$httpGet = New-Object System.Net.Http.HttpClient($getHandler)
foreach ($c in $http, $httpGet) {
    $c.Timeout = [TimeSpan]::FromSeconds(30)
    $null = $c.DefaultRequestHeaders.TryAddWithoutValidation('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36')
    $null = $c.DefaultRequestHeaders.TryAddWithoutValidation('Accept-Language', 'fr-FR,fr;q=0.9,en;q=0.8')
}

# Only these sites can be fetched through the server
$Allowed = '^(steamcommunity\.com|api\.steampowered\.com|store\.steampowered\.com|[a-z0-9.-]+\.steamstatic\.com|[a-z0-9.-]+\.steamusercontent\.com|steamcdn-a\.akamaihd\.net|www\.youtube\.com|i\.ytimg\.com|chasseur-de-succes\.netlify\.app|raw\.githubusercontent\.com)$'
function Test-Allowed([string]$u) {
    try { $x = [Uri]$u; return ($x.Scheme -eq 'https' -and $x.Host -match $Allowed) } catch { return $false }
}
# Pictures may also come from other guide sites (PowerPyx…): any public https site, never this PC or the local network
function Test-ImgAllowed([string]$u) {
    if (Test-Allowed $u) { return $true }
    try {
        $x = [Uri]$u
        if ($x.Scheme -ne 'https' -or $x.HostNameType -ne 'Dns' -or $x.Host -notmatch '\.[a-z]{2,}$' -or $x.Host -match '(^|\.)(localhost|local|lan|home|internal)$') { return $false }
        foreach ($ip in [Net.Dns]::GetHostAddresses($x.Host)) {
            $s = $ip.ToString()
            if ([Net.IPAddress]::IsLoopback($ip) -or $s -match '^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1$|f[cd]|fe80)') { return $false }
        }
        return $true
    } catch { return $false }
}
function Get-Bytes([string]$u) {
    # A public page may answer with a redirect to http://127.0.0.1 or to the home network: the address check
    # made before the request must hold for every hop, so redirects are followed here (5 at most).
    for ($hop = 0; $hop -le 5; $hop++) {
        $resp = $httpGet.GetAsync($u).GetAwaiter().GetResult()
        $code = [int]$resp.StatusCode
        if ($code -ge 300 -and $code -lt 400 -and $resp.Headers.Location) {
            $next = (New-Object Uri([Uri]$u, $resp.Headers.Location)).AbsoluteUri
            $resp.Dispose()
            if (-not (Test-ImgAllowed $next)) { break }
            # Steam sends some games to their short name (/stats/239030/ -> /stats/PapersPlease?tab=achievements)
            # and drops ?xml=1 on the way: the page then gets HTML and reads it as a private profile. Keep xml and l.
            $from = [Uri]$u; $to = [Uri]$next
            if ($from.Host -eq 'steamcommunity.com' -and $to.Host -eq 'steamcommunity.com' -and $from.Query -match '[?&]xml=1' -and $to.Query -notmatch '[?&]xml=') {
                $keep = @([regex]::Matches($from.Query, '(?<=[?&])(xml|l)=[^&]*') | ForEach-Object { $_.Value }) -join '&'
                $next += $(if ($to.Query) { '&' } else { '?' }) + $keep
            }
            $u = $next
            continue
        }
        $bytes = $resp.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
        return @{ ok = $resp.IsSuccessStatusCode; bytes = $bytes }
    }
    return @{ ok = $false; bytes = [byte[]]@() }
}
function Get-Mime([byte[]]$b) {
    if ($b.Length -ge 4 -and $b[0] -eq 0x89 -and $b[1] -eq 0x50) { return 'image/png' }
    if ($b.Length -ge 3 -and $b[0] -eq 0x47 -and $b[1] -eq 0x49 -and $b[2] -eq 0x46) { return 'image/gif' }
    if ($b.Length -ge 12 -and $b[8] -eq 0x57 -and $b[9] -eq 0x45 -and $b[10] -eq 0x42 -and $b[11] -eq 0x50) { return 'image/webp' }
    return 'image/jpeg'
}

$Token = [guid]::NewGuid().ToString('N')

function Send($ctx, [int]$code, [byte[]]$bytes, [string]$type, [string]$cache = 'no-store') {
    $res = $ctx.Response
    $res.StatusCode = $code
    $res.ContentType = $type
    $res.Headers['Cache-Control'] = $cache
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
    $res.OutputStream.Close()
}
function Send-Text($ctx, [int]$code, [string]$text, [string]$type = 'text/plain; charset=utf-8') {
    Send $ctx $code $Utf8.GetBytes($text) $type
}
function Send-Json($ctx, $obj) {
    Send-Text $ctx 200 (ConvertTo-Json -InputObject $obj -Compress -Depth 5) 'application/json; charset=utf-8'
}
# Keyboard shortcuts (tick / untick the walkthrough, even in game): a hidden helper while shortcuts are set, stops with this server
# The phone (same Wi-Fi): outils\Chasseur-Telephone.exe listens on the home network and relays to this server.
# On while « telephone.txt » (the key in the QR code address) exists.
$TelExe = Join-Path $Root 'outils\Chasseur-Telephone.exe'
$TelEtat = Join-Path $Root 'demandes\telephone-etat.json'
function Get-TelephoneEtat {
    $kf = Join-Path $Root 'telephone.txt'
    if (-not (Test-Path $kf)) { return @{ actif = $false } }
    $k = ([IO.File]::ReadAllText($kf)).Trim()
    $e = $null; try { $e = [IO.File]::ReadAllText($TelEtat) | ConvertFrom-Json } catch {}
    $vivant = $e -and $e.serveur -eq $PID -and $e.pid -and (Get-Process -Id $e.pid -ErrorAction SilentlyContinue)
    if (-not $vivant -or -not $e.port) { return @{ actif = $true; pret = $false; erreur = $(if ($e -and $e.serveur -eq $PID) { [string]$e.erreur } else { '' }) } }
    return @{ actif = $true; pret = $true; urls = @(@($e.ips) | Where-Object { $_ } | ForEach-Object { "http://$($_):$($e.port)/t/$k/" }) }
}
function Start-Telephone([switch]$Attendre) {
    if (-not (Test-Path (Join-Path $Root 'telephone.txt')) -or -not (Test-Path $TelExe)) { return }
    if ((Get-TelephoneEtat).pret) { return }
    Remove-Item $TelEtat -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force (Split-Path $TelEtat) | Out-Null
    Start-Process $TelExe -ArgumentList @('--root', "`"$Root`"", '--port', ([Uri]$Url).Port, '--token', $Token, '--pid', $PID)
    if ($Attendre) { for ($i = 0; $i -lt 48 -and -not (Test-Path $TelEtat); $i++) { Start-Sleep -Milliseconds 250 } }
}
function Stop-Telephone {
    $e = $null; try { $e = [IO.File]::ReadAllText($TelEtat) | ConvertFrom-Json } catch {}
    if ($e -and $e.pid) { Get-Process -Id $e.pid -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $TelExe } | Stop-Process -Force -ErrorAction SilentlyContinue }
    Remove-Item $TelEtat -ErrorAction SilentlyContinue
}
# Windows may block it (« Annuler » on its question, or a « public » network): allow this program, home network only (asks for admin)
function Open-ParefeuTelephone {
    $exe = $TelExe.Replace("'", "''")
    $cmd = "Get-NetFirewallApplicationFilter -Program '$exe' -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { `$_.Action -eq 'Block' } | Remove-NetFirewallRule; " +
        "Remove-NetFirewallRule -DisplayName 'Chasseur de Succes (telephone)' -ErrorAction SilentlyContinue; " +
        "New-NetFirewallRule -DisplayName 'Chasseur de Succes (telephone)' -Direction Inbound -Program '$exe' -Action Allow -Protocol TCP -LocalPort 8790-8799 -RemoteAddress LocalSubnet -Profile Any | Out-Null"
    try {
        $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd)))
        $null = $p.WaitForExit(30000)
        return 'ok'
    } catch { return 'annule' }
}
function Start-Raccourcis {
    $f = Join-Path $Root 'raccourcis.json'
    if (-not (Test-Path $f)) { return }
    if ([IO.File]::ReadAllText($f).Trim() -in '', '{}') { [IO.File]::WriteAllText((Join-Path $Jobs 'raccourcis-etat.json'), '{"cocher":"aucun","decocher":"aucun"}'); return }   # a running helper also sees the change and lets the keys go
    Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', (Join-Path $Root 'outils\raccourcis.ps1'), '-Serveur', $PID)
}

$Jobs = Join-Path $Root 'demandes'
# Steam accounts known on this PC (loginusers.vdf), and the one chosen in the app (compte.json)
function Get-Comptes([string]$steamPath) {
    $vdf = Join-Path $steamPath 'config\loginusers.vdf'
    if (-not (Test-Path $vdf)) { return }
    $t = [IO.File]::ReadAllText($vdf, $Utf8)
    foreach ($m in [regex]::Matches($t, '"(\d{17})"\s*\{([^}]*)\}')) {
        $b = $m.Groups[2].Value; $persona = ''
        if ($b -match '"PersonaName"\s*"([^"]*)"') { $persona = $Matches[1] }
        [pscustomobject]@{ id64 = $m.Groups[1].Value; persona = $persona; recent = ($b -match '"MostRecent"\s*"1"') }
    }
}
function Get-Compte {
    $f = Join-Path $Root 'compte.json'
    if (-not (Test-Path $f)) { return $null }
    try { $c = [IO.File]::ReadAllText($f, $Utf8) | ConvertFrom-Json; if ([string]$c.id64 -match '^\d{17}$') { return $c } } catch {}
    return $null
}
function Get-SteamPath {
    $p = (Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name SteamPath -ErrorAction SilentlyContinue).SteamPath
    if (-not $p) { $p = 'C:/Program Files (x86)/Steam' }
    return $p
}
function Get-GuideFile([string]$key) {
    if ($key -notmatch '^[a-z0-9-]{1,80}$') { throw 'nom de guide invalide' }
    return Join-Path $Guides "$key.json"
}
function Get-CleSteam {
    $f = Join-Path $Root 'cle-api-steam.txt'
    if (-not (Test-Path $f)) { return '' }
    $c = ([IO.File]::ReadAllText($f, $Utf8)).Trim()
    if ($c -match '^[0-9A-Fa-f]{32}$') { return $c }
    return ''
}

function Handle($ctx) {
    $req = $ctx.Request
    $path = $req.Url.AbsolutePath
    if (-not $req.IsLocal -or ($req.Url.Host -ne 'localhost' -and $req.Url.Host -ne '127.0.0.1')) { Send-Text $ctx 403 'interdit'; return }

    # the pages holding the token can't be shown inside another site's frame (a hidden frame + a fake button
    # would make the player click in the app without knowing it)
    if ($path -eq '/' -or $path -eq '/mini') {
        $ctx.Response.Headers['X-Frame-Options'] = 'DENY'
        $ctx.Response.Headers['Content-Security-Policy'] = "frame-ancestors 'none'"
    }
    if ($path -eq '/') {
        $html = [IO.File]::ReadAllText((Join-Path $Root 'chasseur-local.html'), $Utf8).Replace('__CHASSEUR_TOKEN__', $Token)
        Send-Text $ctx 200 $html 'text/html; charset=utf-8'; return
    }
    if ($path -eq '/mini') {
        $html = [IO.File]::ReadAllText((Join-Path $Root 'chasseur-mini.html'), $Utf8).Replace('__CHASSEUR_TOKEN__', $Token)
        Send-Text $ctx 200 $html 'text/html; charset=utf-8'; return
    }
    # OBS overlay page served from here: OBS's Chromium blocks a local file page from fetching localhost
    if ($path -eq '/obs') {
        Send-Text $ctx 200 ([IO.File]::ReadAllText((Join-Path $Root 'obs\succes-overlay.html'), $Utf8)) 'text/html; charset=utf-8'; return
    }
    # OBS overlay: only the counter, readable without the token. The overlay page also tries the other ports
    # (the server may have restarted on another one): those pages may read it, not any website open in the browser.
    if ($path -eq '/api/overlay-etat') {
        $origin = [string]$req.Headers['Origin']
        if ($origin -match '^http://(localhost|127\.0\.0\.1):(877[7-9]|878[0-6])$') {
            $ctx.Response.Headers['Access-Control-Allow-Origin'] = $origin
            $ctx.Response.Headers['Vary'] = 'Origin'
        }
        Send-Text $ctx 200 $script:Overlay 'application/json; charset=utf-8'; return
    }
    if ($path -eq '/chasseur.ico') { Send $ctx 200 ([IO.File]::ReadAllBytes((Join-Path $Root 'chasseur.ico'))) 'image/x-icon' 'max-age=86400'; return }
    if ($path -eq '/api/hello') { Send-Text $ctx 200 'chasseur-public'; return }

    $q = $req.QueryString
    $tok = $req.Headers['X-Token']
    if (-not $tok) { $tok = $q['t'] }
    if ($tok -ne $Token) { Send-Text $ctx 403 'jeton invalide : recharge la page'; return }

    switch ($path) {
        '/api/ping' { Send-Text $ctx 200 'ok' }
        '/api/get' {
            $u = $q['url']
            if (-not (Test-ImgAllowed $u)) { Send-Text $ctx 400 "adresse refusée : $u"; return }
            # the Steam API key only goes to Steam's API, the page asks with a placeholder
            if ($u.StartsWith('https://api.steampowered.com/') -and $u.Contains('__CLE__')) { $u = $u.Replace('__CLE__', (Get-CleSteam)) }
            Send $ctx 200 (Get-Bytes $u).bytes 'text/plain; charset=utf-8'
        }
        '/api/cle-steam' {
            # the user's own Steam API key (guide lists of games rated for adults), kept next to this script
            $f = Join-Path $Root 'cle-api-steam.txt'
            if ($req.HttpMethod -eq 'POST') {
                $c = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd().Trim()
                if (-not $c) { Remove-Item $f -ErrorAction SilentlyContinue }
                elseif ($c -match '^[0-9A-Fa-f]{32}$') { [IO.File]::WriteAllText($f, $c, $Utf8) }
                else { Send-Text $ctx 400 'clé invalide'; return }
            }
            Send-Json $ctx @{ ok = [bool](Get-CleSteam) }
        }
        '/api/img' {
            $u = $q['url']
            if (-not (Test-ImgAllowed $u)) { Send-Text $ctx 400 'adresse refusée'; return }
            $sha = [BitConverter]::ToString([Security.Cryptography.SHA1]::Create().ComputeHash($Utf8.GetBytes($u))).Replace('-', '').ToLower()
            $f = Join-Path $Cache "$sha.img"
            if (-not (Test-Path $f)) {
                $r = Get-Bytes $u
                if (-not $r.ok -or $r.bytes.Length -lt 100) { Send-Text $ctx 404 'image introuvable'; return }
                [IO.File]::WriteAllBytes($f, $r.bytes)
            }
            $fi = Get-Item -LiteralPath $f
            if ($fi.LastWriteTime -lt (Get-Date).AddDays(-7)) { try { $fi.LastWriteTime = Get-Date } catch {} }   # still in use: kept by the cleanup
            $b = [IO.File]::ReadAllBytes($f)
            Send $ctx 200 $b (Get-Mime $b) 'max-age=86400'
        }
        '/api/reg' {
            $n = $q['name']
            if ($n -ne 'RunningAppID' -and $n -ne 'SteamPath') { Send-Text $ctx 400 'valeur refusée'; return }
            $v = (Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name $n -ErrorAction SilentlyContinue).$n
            $val = $null
            if ($null -ne $v) { $val = [string]$v }
            Send-Json $ctx @{ value = $val }
        }
        '/api/steam' {
            $p = Get-SteamPath
            $c = Get-Compte
            if ($c) { Send-Json $ctx @{ path = $p; id64 = [string]$c.id64; persona = [string]$c.persona }; return }
            $l = @(Get-Comptes $p)
            $pick = $l | Where-Object { $_.recent } | Select-Object -First 1
            if (-not $pick) { $pick = $l | Select-Object -First 1 }
            Send-Json $ctx @{ path = $p; id64 = $(if ($pick) { $pick.id64 } else { $null }); persona = $(if ($pick) { $pick.persona } else { '' }) }
        }
        '/api/compte' {
            $f = Join-Path $Root 'compte.json'
            if ($req.HttpMethod -eq 'POST') {
                $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
                if ([string]$d.id64 -notmatch '^\d{17}$') { Send-Text $ctx 400 'compte invalide'; return }
                [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject @{ id64 = [string]$d.id64; persona = [string]$d.persona } -Compress), $Utf8)
                Send-Text $ctx 200 'ok'; return
            }
            $c = Get-Compte
            $l = @(Get-Comptes (Get-SteamPath) | ForEach-Object { @{ id64 = $_.id64; persona = $_.persona } })
            Send-Json $ctx @{ choisi = $(if ($c) { [string]$c.id64 } else { $null }); comptes = $l }
        }
        '/api/guides' {
            $out = foreach ($f in Get-ChildItem -Path $Guides -Filter '*.json') { try { Get-Resume $f } catch {} }
            Send-Json $ctx @($out)
        }
        '/api/categories' {
            # the categories of « Mes guides » (their order, and the empty ones): a JSON list of names
            $f = Join-Path $Root 'categories.json'
            if ($req.HttpMethod -eq 'POST') {
                $body = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd()
                # PowerShell 5 hands a JSON array down the pipe as ONE object: foreach walks its items
                $l = @(foreach ($x in ($body | ConvertFrom-Json)) { ([string]$x).Trim() }) | Where-Object { $_ -and $_.Length -le 40 } | Select-Object -Unique -First 200
                $l = @($l)
                [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject $l -Compress), $Utf8)
                Send-Text $ctx 200 'ok'; return
            }
            Send-Text $ctx 200 $(if (Test-Path $f) { [IO.File]::ReadAllText($f, $Utf8) } else { '[]' }) 'application/json; charset=utf-8'
        }
        '/api/guide' {
            $f = Get-GuideFile $q['key']
            if ($req.HttpMethod -eq 'POST') {
                $body = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd()
                $null = $body | ConvertFrom-Json   # refuses broken JSON
                # written aside then swapped in: a crash mid-write never leaves a half guide
                $tmp = [IO.Path]::ChangeExtension($f, '.tmp')
                [IO.File]::WriteAllText($tmp, $body, $Utf8)
                try { if (Test-Path $f) { [IO.File]::Replace($tmp, $f, $null) } else { [IO.File]::Move($tmp, $f) } }
                catch { [IO.File]::WriteAllText($f, $body, $Utf8); Remove-Item $tmp -ErrorAction SilentlyContinue }
                Send-Text $ctx 200 'ok'
            } elseif (Test-Path $f) {
                if ($q['apres'] -match '^\d{1,15}$') {
                    $u = $null; try { $u = (Get-Resume (Get-Item -LiteralPath $f)).updated } catch {}
                    if ($u -and [double]$u -le [double]$q['apres']) { Send $ctx 204 ([byte[]]@()) 'text/plain'; return }
                }
                Send $ctx 200 ([IO.File]::ReadAllBytes($f)) 'application/json; charset=utf-8'
            } else { Send-Text $ctx 404 'guide introuvable' }
        }
        '/api/guide-delete' {
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            $f = Get-GuideFile $q['key']
            if (Test-Path $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, 'OnlyErrorDialogs', 'SendToRecycleBin') }
            Send-Text $ctx 200 'ok'
        }
        '/api/statsbin' {
            # Steam client cache of achievements/stats for one game (read only)
            $n = $q['name']
            if ($n -notmatch '^UserGameStats(Schema)?_(\d+_)?\d+\.bin$') { Send-Text $ctx 400 'fichier refusé'; return }
            $p = (Get-ItemProperty -Path 'HKCU:\Software\Valve\Steam' -Name SteamPath -ErrorAction SilentlyContinue).SteamPath
            $f = Join-Path $p "appcache\stats\$n"
            if (Test-Path $f) { Send $ctx 200 ([IO.File]::ReadAllBytes($f)) 'application/octet-stream' } else { Send-Text $ctx 404 'pas de cache' }
        }
        '/api/raccourcis' {
            # keyboard shortcuts that tick the walkthrough (outils\raccourcis.ps1 registers them for the whole PC)
            $f = Join-Path $Root 'raccourcis.json'; $e = Join-Path $Jobs 'raccourcis-etat.json'
            if ($req.HttpMethod -eq 'POST') {
                $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
                $o = @{}
                foreach ($n in 'cocher', 'decocher') {
                    $k = $d.$n
                    if ($k -and [int]$k.vk -gt 0 -and [int]$k.vk -lt 256 -and [int]$k.mods -ge 0 -and [int]$k.mods -lt 16) { $o[$n] = @{ mods = [int]$k.mods; vk = [int]$k.vk; nom = ([string]$k.nom).Substring(0, [Math]::Min(40, ([string]$k.nom).Length)) } }
                }
                Remove-Item $e -ErrorAction SilentlyContinue
                [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject $o -Compress), $Utf8)
                Start-Raccourcis
                # the listener answers within ~2 s: « ok » or « pris » (another program already uses that key)
                for ($i = 0; $i -lt 30 -and -not (Test-Path $e); $i++) { Start-Sleep -Milliseconds 150 }
            }
            $c = $null; try { $c = [IO.File]::ReadAllText($f) | ConvertFrom-Json } catch {}
            $st = $null; try { $st = [IO.File]::ReadAllText($e) | ConvertFrom-Json } catch {}
            Send-Json $ctx @{ cocher = $c.cocher; decocher = $c.decocher; etat = $st }
        }
        '/api/commande' {
            # Stream Deck key → « demandes/commande.txt » (ignored when older than 15 s)
            # the mini window gets them; the main window only when no mini window is open
            $f = Join-Path $Jobs 'commande.txt'
            $c = ''
            if ($q['qui'] -eq 'principale' -and [ChasseurWin]::Find('Chasseur · En jeu|localhost_/mini').ToInt64()) { Send-Text $ctx 200 ''; return }
            if (Test-Path $f) {
                if (((Get-Date) - (Get-Item $f).LastWriteTime).TotalSeconds -lt 15) { $c = [IO.File]::ReadAllText($f).Trim() }
                Remove-Item $f -ErrorAction SilentlyContinue
            }
            Send-Text $ctx 200 $c
        }
        '/api/envoyer-guide' {
            # a guide for the website's library: Netlify drops form posts made by the page itself, so this server sends it
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
            if ([string]$d.fichier -notmatch '^[a-z0-9-]{1,80}\.chasseur$') { Send-Text $ctx 400 'nom de fichier refusé'; return }
            $form = New-Object Net.Http.MultipartFormDataContent
            foreach ($k in 'form-name', 'pseudo', 'jeu', 'message') { $form.Add((New-Object Net.Http.StringContent([string]$d.$k, $Utf8)), $k) }
            $file = New-Object Net.Http.ByteArrayContent(, $Utf8.GetBytes([string]$d.contenu))
            $file.Headers.ContentType = 'application/json'
            $form.Add($file, 'fichier', [string]$d.fichier)
            $r = $http.PostAsync('https://chasseur-de-succes.netlify.app/', $form).GetAwaiter().GetResult()
            if ($r.IsSuccessStatusCode) { Send-Text $ctx 200 'ok' } else { Send-Text $ctx 502 "le site a répondu $([int]$r.StatusCode)" }
        }
        '/api/demander-guide' {
            # « Demander un guide préparé par Kammy »: only the game's name and appid go to the website's form
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
            if ([string]$d.appid -notmatch '^\d{1,10}$') { Send-Text $ctx 400 'jeu refusé'; return }
            $jeu = [string]$d.jeu; if ($jeu.Length -gt 80) { $jeu = $jeu.Substring(0, 80) }
            $form = New-Object Net.Http.MultipartFormDataContent
            $form.Add((New-Object Net.Http.StringContent('demande-guide', $Utf8)), 'form-name')
            $form.Add((New-Object Net.Http.StringContent($jeu, $Utf8)), 'jeu')
            $form.Add((New-Object Net.Http.StringContent([string]$d.appid, $Utf8)), 'appid')
            $r = $http.PostAsync('https://chasseur-de-succes.netlify.app/', $form).GetAwaiter().GetResult()
            if ($r.IsSuccessStatusCode) { Send-Text $ctx 200 'ok' } else { Send-Text $ctx 502 "le site a répondu $([int]$r.StatusCode)" }
        }
        '/api/overlay' {
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
            $d | Add-Member -NotePropertyName maj -NotePropertyValue ([DateTimeOffset]::Now.ToUnixTimeMilliseconds()) -Force
            $script:Overlay = ConvertTo-Json -InputObject $d -Compress -Depth 4
            $script:OverlayPageAt = Get-Date
            Send-Text $ctx 200 'ok'
        }
        '/api/captures' {
            # collectible photos from a guide video, taken in the background by outils\captures-video.ps1
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            try { & (Join-Path $Root 'outils\captures-video.ps1') -Verifier }
            catch { Send-Text $ctx 400 "yt-dlp et ffmpeg ne sont pas installés : relance « Installer Chasseur de Succès » en gardant la case « Photos des collectibles depuis les vidéos »."; return }
            $d = (New-Object IO.StreamReader($req.InputStream, $Utf8)).ReadToEnd() | ConvertFrom-Json
            $v = [string]$d.video; $temps = (@($d.temps) | ForEach-Object { [int]$_ }) -join ','
            if ($v -notmatch '^[\w-]{11}$' -or $temps -notmatch '^\d+(,\d+){0,399}$') { Send-Text $ctx 400 'demande refusée'; return }
            $dir = Join-Path $Root "cache\videos\$v"
            New-Item -ItemType Directory -Force $dir | Out-Null
            Remove-Item (Join-Path $dir 'fini.txt') -ErrorAction SilentlyContinue
            # paths go between single quotes: a Windows user name like O'Brien must not end the string
            $q = { param([string]$s) "'" + $s.Replace("'", "''") + "'" }
            $ps = "& $(& $q (Join-Path $Root 'outils\captures-video.ps1')) -Video '$v' -Temps '$temps' -Dossier $(& $q $dir) *> $(& $q (Join-Path $dir 'journal.txt')); Set-Content $(& $q (Join-Path $dir 'fini.txt')) ok"
            $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($ps))
            Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $enc)
            Send-Text $ctx 200 'ok'
        }
        '/api/captures-etat' {
            $v = $q['v']; $temps = [string]$q['temps']
            if ($v -notmatch '^[\w-]{11}$') { Send-Text $ctx 400 'refusé'; return }
            $dir = Join-Path $Root "cache\videos\$v"
            $n = @($temps -split ',' | Where-Object { $_ -match '^\d+$' -and (Test-Path (Join-Path $dir "$_.jpg")) }).Count
            Send-Json $ctx @{ faits = $n; fini = (Test-Path (Join-Path $dir 'fini.txt')) }
        }
        '/api/capture' {
            $v = $q['v']; $s = $q['s']
            if ($v -notmatch '^[\w-]{11}$' -or $s -notmatch '^\d+$') { Send-Text $ctx 400 'refusé'; return }
            $f = Join-Path $Root "cache\videos\$v\$s.jpg"
            if (Test-Path $f) { Send $ctx 200 ([IO.File]::ReadAllBytes($f)) 'image/jpeg' 'max-age=86400' } else { Send-Text $ctx 404 'pas de photo' }
        }
        '/api/mini-ouvrir' {
            if ($req.HttpMethod -ne 'POST') { Send-Text $ctx 405 'POST seulement'; return }
            Open-Mini ([int]$q['appid'])
            Send-Text $ctx 200 'ok'
        }
        '/api/telephone' {
            $kf = Join-Path $Root 'telephone.txt'
            $a = $q['action']; $pf = $null
            if ($req.HttpMethod -eq 'POST') {
                if ($a -eq 'on' -or $a -eq 'nouveau') {
                    if ($a -eq 'nouveau') { Stop-Telephone }
                    if ($a -eq 'nouveau' -or -not (Test-Path $kf)) { [IO.File]::WriteAllText($kf, [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N').Substring(0, 8), $Utf8) }
                    Start-Telephone -Attendre
                } elseif ($a -eq 'off') { Remove-Item $kf -ErrorAction SilentlyContinue; Stop-Telephone }
                elseif ($a -eq 'parefeu') { $pf = Open-ParefeuTelephone }
            }
            $st = Get-TelephoneEtat
            if ($pf) { $st.parefeu = $pf }
            Send-Json $ctx $st
        }
        default { Send-Text $ctx 404 'inconnu' }
    }
}

$L = $null
foreach ($p in $Ports) {
    if ($Busy -contains $p) { continue }
    $try = New-Object System.Net.HttpListener
    $try.Prefixes.Add("http://localhost:$p/")
    try { $try.Start(); $L = $try; $Url = "http://localhost:$p/"; break } catch { $try.Close() }
}
if (-not $L) {
    try { $Mutex.ReleaseMutex() } catch {}
    $null = (New-Object -ComObject WScript.Shell).Popup("Impossible de démarrer : les ports $($Ports[0]) à $($Ports[-1]) sont tous utilisés par d'autres programmes.", 0, 'Chasseur de Succès', 48)
    exit 1
}
Start-Raccourcis
Start-Telephone
if (-not $SansFenetre) { Open-Window }
try { $Mutex.ReleaseMutex() } catch {}

# The page asks the server something every minute while it is open: stop after 10 min of silence
# (in -Veille mode it never stops). Every 10 s it also looks whether a Steam game started or stopped.
$last = Get-Date; $watched = [DateTime]::MinValue
while ($L.IsListening) {
    $async = $L.BeginGetContext($null, $null)
    while (-not $async.AsyncWaitHandle.WaitOne(10000)) {
        if (-not $Veille -and ((Get-Date) - $last).TotalMinutes -gt 10) { $L.Stop(); exit }
        try { Watch-Game } catch {}; try { Feed-Overlay } catch {}; $watched = Get-Date
    }
    $ctx = $L.EndGetContext($async)
    $last = Get-Date
    try { Handle $ctx } catch { try { Send-Text $ctx 500 $_.Exception.Message } catch {} }
    if (((Get-Date) - $watched).TotalSeconds -gt 10) { try { Watch-Game } catch {}; try { Feed-Overlay } catch {}; $watched = Get-Date }
}
