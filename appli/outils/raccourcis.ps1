# Raccourcis clavier globaux (marchent aussi en jeu) pour cocher / décocher la soluce pas à pas.
# Lancé (caché) par serveur.ps1 ; lit « raccourcis.json » {cocher:{mods,vk,nom}, decocher:{…}} et, quand une touche est pressée,
# écrit la commande dans « demandes\commande.txt » comme une touche Stream Deck. État dans « demandes\raccourcis-etat.json ».
# S'arrête quand le serveur (-Serveur <pid>) s'arrête ; relit le fichier de réglages quand il change.
param([int]$Serveur = 0)
$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Conf = Join-Path $Root 'raccourcis.json'
$Jobs = Join-Path $Root 'demandes'
New-Item -ItemType Directory -Force $Jobs | Out-Null

$nomMutex = 'Local\ChasseurDeSuccesRaccourcis-' + ($Root -replace '\W', '_')   # one per installed copy
$m = New-Object Threading.Mutex($false, $nomMutex)
if (-not $m.WaitOne(0)) { exit }

Add-Type -ReferencedAssemblies System.Windows.Forms @"
using System; using System.Runtime.InteropServices; using System.Windows.Forms;
public class ChasseurTouches : NativeWindow, IDisposable {
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
    public event Action<int> Touche;
    public ChasseurTouches() { CreateHandle(new CreateParams()); }
    public bool Prendre(int id, uint mods, uint vk) { UnregisterHotKey(Handle, id); return vk == 0 || RegisterHotKey(Handle, id, mods | 0x4000, vk); }   // 0x4000 = no repeat
    public void Lacher(int id) { UnregisterHotKey(Handle, id); }
    protected override void WndProc(ref Message msg) { if (msg.Msg == 0x0312 && Touche != null) Touche(msg.WParam.ToInt32()); base.WndProc(ref msg); }
    public void Dispose() { Lacher(1); Lacher(2); DestroyHandle(); }
}
"@
Add-Type -AssemblyName System.Windows.Forms

$noms = @{ 1 = 'cocher'; 2 = 'decocher' }
$w = New-Object ChasseurTouches
$w.add_Touche({ param($id) try { [IO.File]::WriteAllText((Join-Path $Jobs 'commande.txt'), $noms[$id]) } catch {} })

$script:vu = $null
function Charger {
    $t = if (Test-Path $Conf) { (Get-Item $Conf).LastWriteTimeUtc } else { [datetime]::MinValue }
    if ($t -eq $script:vu) { return }
    $script:vu = $t
    $c = $null; try { $c = [IO.File]::ReadAllText($Conf) | ConvertFrom-Json } catch {}
    $etat = @{}
    foreach ($id in 1, 2) {
        $k = if ($c) { $c.($noms[$id]) } else { $null }
        if ($k -and $k.vk) { $etat[$noms[$id]] = if ($w.Prendre($id, [uint32]$k.mods, [uint32]$k.vk)) { 'ok' } else { 'pris' } }
        else { $w.Lacher($id); $etat[$noms[$id]] = 'aucun' }
    }
    [IO.File]::WriteAllText((Join-Path $Jobs 'raccourcis-etat.json'), ($etat | ConvertTo-Json -Compress))
}

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 1500
$timer.add_Tick({
    if ($Serveur -and -not (Get-Process -Id $Serveur -ErrorAction SilentlyContinue)) { $timer.Stop(); $w.Dispose(); [Windows.Forms.Application]::Exit(); return }
    try { Charger } catch {}
})
Charger
$timer.Start()
[Windows.Forms.Application]::Run()
