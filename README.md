# Chasseur de Succès

Appli gratuite pour viser le 100 % des succès Steam : un guide par jeu (ratables, étapes, soluce pas à pas à cocher),
mise à jour en direct avec tes succès Steam, mini-fenêtre en jeu et suivi sur téléphone.

- **Site et téléchargement :** https://chasseurdesucces.fr
- **Version :** 4.4 · **télécharger l'appli :** [dernière version](https://github.com/Kammy64/chasseur-de-succes-public/releases/latest) (installateur Windows ou zip)

## Ce dépôt

| Dossier | Contenu |
|---|---|
| `appli/` | L'appli publique telle qu'elle est distribuée (lancée par `Chasseur de Succes.exe` sous Windows). |
| `sources/` | Le moteur qui assemble les guides sans IA (`moteur-public.js`) et le module « Sur mon téléphone ». |
| `guides-ia/` | Guides préparés par une IA locale (sur le PC de l'auteur) à partir des guides de la communauté, à la demande des joueurs. Non vérifiés à la main. |

Le programme du téléphone (`Chasseur-Telephone.exe`) n'est pas inclus en binaire : sa source est `sources/telephone/Telephone.cs`
(compilée avec le compilateur C# de .NET Framework 4).

## Fonctionnement

L'appli tourne en local : un petit serveur PowerShell (`serveur.ps1`) sert la page dans le navigateur et lit tes succès Steam.
Rien n'est envoyé ailleurs ; le téléphone passe par le Wi-Fi de la maison.

## Licence

Code sous licence [MIT](LICENSE) : tu peux le réutiliser, le modifier et le redistribuer, en gardant la mention de l'auteur.
Les noms et images des jeux restent à leurs éditeurs.

Fait par [kammy64](https://www.twitch.tv/kammy64). Non affilié à Valve ni à Steam.
