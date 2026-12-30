---
name: my-art
description: Accroche des images et des vidéos dans My Art, la galerie d'art locale de l'utilisateur, et l'ouvre dans son navigateur. À utiliser quand il dit « ouvre My Art », « ouvre ma galerie », « accroche cette image », « mets ça au mur », « décroche », « écris le cartel », ou quand il vient de choisir la version finale d'un visuel ou d'une vidéo et veut la garder. Also use for "open my gallery", "hang this image", "add this to My Art". Ne crée pas de visuel.
---

# My Art

La commande est `bin/my-art.mjs`, deux dossiers au-dessus de celui de ce SKILL.md. Lance-la avec Node 20 ou plus récent, par son chemin absolu entre guillemets :

```bash
node "<dossier de ce SKILL.md>/../../bin/my-art.mjs" ouvrir
```

La galerie est dans `~/My Art` et son cache dans `~/.cache/my-art`, hors du dossier de travail. Si ton bac à sable refuse d'y écrire ou d'ouvrir un port local, demande l'autorisation pour cette commande au lieu de changer de dossier.

## Accrocher

```bash
node "…/my-art.mjs" accrocher "<fichier>" --titre "La mer" --marque "Marée" --rubrique affiches --type "Affiche"
```

1. Regarde l'image avant de remplir la fiche. Une vidéo va toujours dans la rubrique `videos`.
2. Rubriques : `applis`, `affiches`, `logos`, `sites`, `ecrans`, `portraits`, `documents`, `videos`.
3. `--marque` est le client, la marque ou le projet : les œuvres d'une même marque forment une exposition. Demande-la si rien ne l'indique.
4. `--idee` (la phrase du cartel) et `--choix` (pourquoi cette version a gagné) reprennent ce que l'utilisateur a dit. S'il n'a rien dit, laisse-les vides. `--choix` a besoin d'une idée.
5. `--variante autre.png` garde une version écartée, à comparer avec la finale. L'option se répète.
6. « déjà au mur » veut dire que ce titre est pris. Nouvelle version de la même œuvre : relance avec le `--id` indiqué, l'ancienne devient une variante. Autre œuvre : change le titre.

Le fichier est copié, l'original reste à sa place. Donne à l'utilisateur l'adresse affichée par la commande.

## Le reste

| Demande | Commande |
|---|---|
| Ouvrir, arrêter | `ouvrir`, `arreter` |
| Voir ce qui est au mur | `liste` |
| Retirer du mur, annuler | `decrocher projet/id`, `raccrocher projet/id` |
| Changer la phrase du cartel | `cartel projet/id "phrase"` |
| Nom affiché au début d'une exposition | `nom "Prénom Nom"` |
| Quelque chose ne marche pas | `etat` |

Décrocher ne supprime aucun fichier. N'efface rien dans `~/My Art` sans que l'utilisateur le demande.
