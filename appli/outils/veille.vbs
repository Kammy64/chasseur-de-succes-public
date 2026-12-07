' Au demarrage de Windows : serveur du Chasseur de Succes en veille, sans fenetre.
' Il ouvre la mini-fenetre quand un jeu Steam qui a un guide demarre.
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\..\serveur.ps1"" -Veille -SansFenetre", 0, False