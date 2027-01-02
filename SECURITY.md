# Politique de sécurité

## Signaler une faille

Ne publie pas le détail d'une faille dans une issue ouverte : elle serait lisible par tout le monde
avant d'être corrigée.

1. Onglet **Security** du dépôt, bouton **Report a vulnerability** : le signalement reste privé entre
   toi et le mainteneur.
2. Si le bouton n'apparaît pas, ouvre une issue qui dit seulement "faille de sécurité à signaler, besoin
   d'un contact privé", sans aucun détail technique.

Indique si possible :

- la version de l'appli (accueil, ou `LISEZ-MOI.txt`) ;
- ce qu'un attaquant peut faire et ce qu'il lui faut pour ça (un site ouvert dans le navigateur, un
  guide `.chasseur` partagé, un appareil sur le même Wi-Fi...) ;
- les étapes pour reproduire.

Le projet est maintenu par une seule personne, sur son temps libre : l'accusé de réception vise une
semaine, le correctif dépend de la gravité. Une faille corrigée est mentionnée dans les notes de la
version qui la corrige.

## Versions suivies

Seule la dernière version publiée dans les
[releases](https://github.com/Kammy64/chasseur-de-succes-public/releases/latest) reçoit les correctifs.
L'appli signale elle-même une nouvelle version sur son accueil.

## Ce qui est concerné

- l'appli : le serveur local (`appli/serveur.ps1`), ses pages (`chasseur-local.html`, mini-fenêtre,
  source OBS), ses outils (`appli/outils/`) ;
- le relais "Sur mon téléphone" (`sources/telephone/Telephone.cs`), qui écoute le réseau local ;
- l'installateur et le zip publiés dans les releases ;
- les guides partagés (`.chasseur`, dossier `guides-ia/`, bibliothèque du site) : un guide ne doit
  jamais pouvoir exécuter de code ni déclencher une action dans l'appli ;
- le site https://chasseurdesucces.fr.

Hors sujet : Steam, YouTube, Google Traduction et les sites des guides de la communauté, que l'appli
ne fait que lire. Une faille chez eux se signale à leurs éditeurs.

## Vérifier un téléchargement

L'installateur n'est pas signé : Windows affiche "Windows a protégé votre ordinateur". Ne télécharge
l'appli que depuis les releases de ce dépôt ou depuis https://chasseurdesucces.fr, jamais depuis un lien
reçu en message privé.

Si la release contient un fichier `SHA256SUMS.txt`, compare l'empreinte du fichier téléchargé avec
celle qui y est notée (PowerShell : `Get-FileHash .ichier.exe`). Si elles diffèrent, ne lance pas le
fichier.
