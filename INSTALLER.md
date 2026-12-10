# Installer inline-comments

Ce mod permet de commenter un passage précis d'une réponse de Claude : on
sélectionne le passage, clic droit → **Comment**, on écrit son commentaire, et
il part avec le message suivant.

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

## 2. Vérifier et passer en français

1. Ouvre une **nouvelle** session dans l'app de bureau.
2. Sélectionne quelques mots d'une réponse de Claude et fais un clic droit :
   l'entrée **Comment** doit apparaître.
3. Le mod est en anglais au départ. Pour le passer en français, tape
   `/comment-settings`, puis choisis **Français** dans la section
   **Language**. L'entrée du clic droit devient **Commenter**.

## 3. Utiliser

1. Sélectionne un passage d'une réponse, clic droit → **Commenter**.
2. Une boîte s'ouvre au-dessus de la zone de saisie : clique dans le champ,
   écris ton commentaire, appuie sur Entrée (Maj+Entrée pour aller à la
   ligne).
3. Le passage est mis en valeur dans la réponse, et le commentaire attend dans
   la boîte.
4. Écris ton message suivant comme d'habitude : les commentaires partent avec
   lui. Ou clique **Envoyer** (ou **Tout envoyer**) pour les envoyer tout de
   suite.

Sur chaque commentaire en attente :

- **Modifier** change son texte (Entrée ou **Enregistrer** pour garder) ;
- **Ajouter un commentaire** en écrit un autre sur le même passage ;
- **Supprimer** le retire.

Sans clic droit (au terminal par exemple) : sélectionne le passage puis tape
`/c ton commentaire`.

## Réglages

Clique sur la roue dentée **⚙** en haut à droite de la boîte des
commentaires, ou tape `/comment-settings`. Un deuxième clic sur la roue
dentée referme la fenêtre. Tu y choisis :

- l'aspect du passage commenté (**Style code** ou **Gras italique**, avec un
  aperçu) ;
- où s'affichent les commentaires (**au-dessus de la zone de saisie**, **dans
  la réponse**, ou **les deux**) ;
- la langue du mod (**English** ou **Français**).

Un choix s'applique tout de suite et reste pour les prochaines sessions.

## Mettre à jour, désinstaller

- **Mettre à jour**, dans un terminal (pas dans une session Claude) :

  ```
  claude plugin marketplace update inline-comments
  claude plugin update inline-comments@inline-comments
  ```

  Puis quitte complètement l'app de bureau et relance-la.
- **Désinstaller :** `/plugin uninstall inline-comments`, ou dans l'app de
  bureau, **+** → **Plugins**.
- N'installe le mod **qu'une seule fois** : deux copies dessinent deux boîtes
  et marquent chaque passage deux fois.

## Un problème, une idée ?

Ouvre une « issue » sur la page GitHub du mod (onglet **Issues**). Voir
[CONTRIBUTING.md](CONTRIBUTING.md).
