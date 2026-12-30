<img src="docs/versailles.jpg" alt="My Art, thème Versailles : deux captures d'applis dans des cadres dorés, sur un mur de velours rouge. L'un des cadres est accroché de travers.">

# My Art

Une galerie d'art pour ce que tu crées avec ton IA. Claude ou Codex accroche tes images et tes vidéos, tu les visites dans ton navigateur.

*A local art gallery for the images and videos you make with Claude Code or Codex. The interface is in French.*

## Installer

Il faut un Mac et [Node.js](https://nodejs.org) 20 ou plus récent.

### La façon simple

Colle cette phrase dans Claude Code ou Codex, sur ton Mac :

```text
Installe My Art depuis https://github.com/RomainLegeais444/my-art en suivant son fichier AGENTS.md.
```

L'IA installe la galerie, puis te propose d'y importer ce que tu as déjà créé. Tu choisis les dossiers où elle regarde, et rien n'est accroché sans ton accord.

### Claude Code, à la main

```bash
claude plugin marketplace add RomainLegeais444/my-art
claude plugin install my-art@my-art
```

### Codex, à la main

```bash
codex plugin marketplace add RomainLegeais444/my-art
codex plugin add my-art@my-art
```

Ouvre ensuite une nouvelle conversation et écris « Ouvre My Art ».

## Utiliser

| Tu dis | Ce qui se passe |
|---|---|
| « Ouvre My Art » | La galerie s'ouvre dans ton navigateur |
| « Importe mes créations dans My Art » | L'IA cherche dans les dossiers que tu choisis et te propose une sélection |
| « Accroche cette image dans My Art » | L'IA la regarde, remplit sa fiche et la met au mur |
| « Voici la nouvelle version, remplace l'ancienne » | L'ancienne reste comme variante, à comparer avec la nouvelle |
| « Décroche le logo » | Il quitte le mur, le fichier reste |

Formats acceptés : PNG, JPG, WebP, GIF, MP4, MOV et M4V.

## Visiter

- **Rubriques** : tout ton travail, en rangées qui défilent.
- **Galerie** : tes images encadrées, sur un mur contemporain, à Versailles, ou la nuit à la lampe torche.
- **Télés** : tes vidéos sur des postes de 1960, 1980, 2000 ou d'aujourd'hui, avec une télécommande.
- **Exposer** : une visite en plein écran, pour montrer ton travail à quelqu'un.

Une nouvelle œuvre arrive sous un drap, à toi de le lever. Et un cadre est toujours de travers.

## Tes fichiers

Chaque œuvre accrochée est copiée dans `~/My Art`. L'original ne bouge pas, et une mise à jour du plugin ne touche pas à ce dossier. Pour sauvegarder ta galerie, copie-le.

My Art tourne sur ta machine et n'envoie rien : pas de compte, pas de statistiques, aucune connexion à internet. Ton IA, elle, voit les images que tu lui demandes d'accrocher.

`ffmpeg` est facultatif. Avec lui, les grandes images sont allégées et les vidéos ont un aperçu. Sans lui, la galerie montre les fichiers d'origine.

## Licence

Le code est sous licence [MIT](LICENSE). Polices, icônes et décors : [LICENCES.md](plugins/my-art/LICENCES.md).
