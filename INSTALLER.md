# Installer inline-comments

Ce mod permet de commenter un passage précis d'une réponse de Claude : on
sélectionne le passage, clic droit → **Comment**, on écrit son commentaire, et
il part avec le prompt suivant.

Il marche dans **l'app de bureau Claude** (Mac, Windows) et au **terminal**.
Pas sur l'app du téléphone.

## 1. Installer

**Dans l'app de bureau :**

1. Clique sur le bouton **+** à côté de la zone de saisie.
2. Choisis **Plugins**, puis **Add marketplace**.
3. Colle `StephanGarin1/inline-comments-plugin` et valide.
4. Choisis **Add plugin**, puis **inline-comments**.

**Ou dans un terminal**, dans une session Claude Code, tape :

```
/plugin install inline-comments --marketplace StephanGarin1/inline-comments-plugin
```

Réponds `y` quand il demande d'ajouter la marketplace, puis appuie sur Entrée
pour garder le premier choix (« user », pour toutes tes sessions).

Rien d'autre à faire : pas de compte GitHub nécessaire, pas de fichier à
modifier.

## 2. Vérifier

Ouvre une **nouvelle** session dans l'app de bureau. Sélectionne quelques mots
d'une réponse de Claude et fais un clic droit : l'entrée **Comment** doit
apparaître.

## 3. Utiliser

1. Sélectionne un passage d'une réponse, clic droit → **Comment**.
2. Une boîte s'ouvre au-dessus de la zone de saisie : clique dans le champ,
   écris ton commentaire, appuie sur Entrée.
3. Le passage est mis en valeur dans la réponse, et le commentaire attend dans
   la boîte.
4. Écris ton prompt suivant comme d'habitude : les commentaires partent avec
   lui. Ou clique **Send** pour les envoyer tout de suite.

Sans clic droit (au terminal par exemple) : sélectionne le passage puis tape
`/c ton commentaire`.

## Mettre à jour, désinstaller

- **Mettre à jour :** tape `/plugin`, la liste indique quand une nouvelle
  version est disponible.
- **Désinstaller :** `/plugin uninstall inline-comments`, ou dans l'app de
  bureau, **+** → **Plugins**.
- N'installe le mod **qu'une seule fois** : deux copies dessinent deux boîtes
  et marquent chaque passage deux fois.

## Un problème, une idée ?

Ouvre une « issue » sur la page GitHub du mod (onglet **Issues**). Voir
[CONTRIBUTING.md](CONTRIBUTING.md).
