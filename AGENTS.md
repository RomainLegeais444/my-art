# My Art : consignes pour Claude Code, Codex et les autres agents

My Art est une galerie locale : un plugin avec un skill, une commande et un petit serveur, sans dépendance à installer.

## Installer pour l'utilisateur

1. Vérifie que tu es sur son Mac, pas dans un environnement distant (`uname` répond `Darwin`), avec Node 20 ou plus récent (`node -v`). Si Node manque, propose `brew install node`, ou l'installateur de https://nodejs.org s'il n'a pas Homebrew, et attends son accord.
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
   Si la commande `claude` ou `codex` n'existe pas dans le terminal (appli de bureau seule), relie le skill à la main. Pour Codex, remplace `~/.claude/skills` par `~/.agents/skills` :
   ```bash
   git clone https://github.com/RomainLegeais444/my-art.git ~/.local/share/my-art
   mkdir -p ~/.claude/skills
   ln -s ~/.local/share/my-art/plugins/my-art/skills/my-art ~/.claude/skills/my-art
   ```
3. `ffmpeg` est facultatif : il allège les images et prépare l'aperçu des vidéos. S'il manque, dis-le et propose de l'installer.
4. Propose tout de suite d'importer ses créations : « Je peux remplir ta galerie avec ce que tu as déjà créé. Dans quels dossiers je regarde ? » S'il accepte, lis le `SKILL.md` installé et suis sa partie « Importer les créations existantes ». Il est dans `~/.claude/plugins/cache/my-art/my-art/<version>/skills/my-art/` pour Claude Code, `~/.codex/plugins/cache/my-art/my-art/<version>/skills/my-art/` pour Codex. S'il refuse, ouvre la galerie avec la commande `ouvrir` de ce même skill.
5. Dis-lui que dans une nouvelle conversation, « Ouvre My Art » et « Accroche cette image dans My Art » suffisent.

## Modifier le code

Le plugin est dans `plugins/my-art/` : `server.mjs` (serveur), `bin/` (commande), `lib/` (fiches et fichiers), `page/` (la galerie), `skills/`. `npm install` puis `npm test` lancent les tests ; il faut ffmpeg et Chrome. Une nouvelle version change le numéro dans `lib/reglages.mjs`, les deux `plugin.json` et `package.json` : un test vérifie qu'ils sont identiques.
