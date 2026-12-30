# My Art : consignes pour Claude Code, Codex et les autres agents

My Art est une galerie locale : un plugin avec un skill, une commande et un petit serveur, sans dépendance à installer.

## Installer pour l'utilisateur

1. Vérifie que tu es sur son ordinateur, pas dans un environnement distant, avec Node 20 ou plus récent : `node -v`. S'il manque, propose de l'installer et attends son accord.
2. Installe le plugin.
   Claude Code :
   ```bash
   claude plugin marketplace add RomainLegeais444/my-art
   claude plugin install my-art@my-art
   ```
   Codex :
   ```bash
   codex plugin marketplace add RomainLegeais444/my-art
   codex plugin add my-art@my-art
   ```
3. `ffmpeg` est facultatif : il allège les images et prépare l'aperçu des vidéos. S'il manque, dis-le et propose de l'installer.
4. Dis à l'utilisateur d'ouvrir une nouvelle conversation et d'écrire « Ouvre My Art ».

## Modifier le code

Le plugin est dans `plugins/my-art/` : `server.mjs` (serveur), `bin/` (commande), `lib/` (fiches et fichiers), `page/` (la galerie), `skills/`. `npm install` puis `npm test` lancent les tests ; il faut ffmpeg et Chrome. Une nouvelle version change le numéro dans `lib/reglages.mjs`, les deux `plugin.json` et `package.json` : un test vérifie qu'ils sont identiques.
