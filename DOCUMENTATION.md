# AVERSE — documentation

AVERSE est une boîte à outils et un carnet de notes en HTML, CSS et JavaScript, sans serveur à soi. L’appli est en ligne à [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/), le dépôt est [GabRealX/averse](https://github.com/GabRealX/averse).

Cette page décrit ce qui existe réellement dans le code aujourd’hui. Pour une présentation courte, voir [README.md](README.md).

## Sommaire

- [Ouvrir et installer](#ouvrir-et-installer)
- [Accueil](#accueil)
- [Les outils](#les-outils)
- [Le carnet](#le-carnet)
- [Raccourcis clavier](#raccourcis-clavier)
- [Apparence](#apparence)
- [Synchro et sécurité](#synchro-et-sécurité)
- [Intelligence artificielle](#intelligence-artificielle)
- [Hors-ligne et cache](#hors-ligne-et-cache)
- [Stockage](#stockage)
- [Structure des fichiers](#structure-des-fichiers)
- [Lancer en local](#lancer-en-local)
- [Tests](#tests)
- [Publier une mise à jour](#publier-une-mise-à-jour)
- [Ajouter un outil](#ajouter-un-outil)
- [Signaler un problème](#signaler-un-problème)

## Ouvrir et installer

L’adresse de l’appli est [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/). C’est une appli web installable (PWA) : le bouton **Installer** apparaît quand le navigateur le propose (Chrome, Edge, Android). Sur iPhone ou iPad, dans Safari, passe par **Partager** puis **Sur l’écran d’accueil**.

Une fois installée :

- des raccourcis ouvrent directement JSON, les outils PDF, l’optimisation d’images, le QR code, ou le carnet ;
- sur ordinateur (Chrome ou Edge), **Ouvrir avec** peut envoyer un PDF, une image, un `.json` ou un fichier texte vers AVERSE ;
- sur Android, **Partager vers AVERSE** envoie un texte, un lien, une image ou un PDF dans une nouvelle note (tag « partage »). Safari sur iPhone ne gère pas cette cible de partage : on peut copier-coller, ou ouvrir le carnet et coller.

Le titre AVERSE reste en haut de l’accueil, les liens sociaux en bas de page (ils sont définis dans `js/data.js`).

## Accueil

L’accueil est une recherche. On y voit le grand titre **AVERSE**, la barre (recherche et IA), puis tes **récents** (jusqu’à 6, hors favoris) et tes **favoris**. Une section vide est cachée. S’il n’y a pas encore de favori, un court conseil l’explique.

Tape quelques lettres (« jsn », « fusion pdf », « qr »…). **Entrée** ouvre le meilleur résultat, ↑ et ↓ pour choisir. Les notes du carnet et les fiches de l’aide-mémoire apparaissent aussi dans les résultats. **Ctrl+K** (⌘+K sur Mac) remet le curseur dans la recherche ; depuis une autre page, ça ramène à l’accueil.

Pour épingler un outil : l’étoile sur sa carte, en haut de sa page, ou un appui long / clic droit. Favoris et récents sont mémorisés dans le navigateur.

**Collage malin** : colle (Ctrl+V) sur l’accueil un JSON, un JWT, une URL, une couleur (`#ff8800`), un horodatage, un UUID, du Base64, une IP, un hash ou une image : l’outil qui convient est proposé.

**Glisser-déposer** un fichier n’importe où : un PDF ouvre les outils PDF, une image propose d’optimiser, convertir, éditer, lire le texte ou mettre en PDF, un autre fichier propose hash ou Base64.

Chaque outil a une adresse (`index.html#/json`, `#/regex`, `#/pdfoutils`…) : on peut la mettre en marque-page, le bouton Retour du navigateur marche. **Échap** revient à la recherche.

Les champs se souviennent de leur dernière valeur, sauf les mots de passe, les clés et les très gros textes. Les résultats ont un bouton copier. En haut de chaque outil, **→ Envoyer vers…** envoie le résultat vers un autre outil, et **→ Carnet** crée une note avec les entrées et les résultats.

Les familles moins utilisées (réseau, électronique, texte et dates, aide-mémoire) sont dans **Autres outils** (`#/autres`). Elles restent trouvables par la recherche.

Pendant une attente d’IA, un petit indicateur animé (un X qui se transforme en « ? », puis en d’autres formes) s’affiche à côté du statut. Si le système demande moins d’animations, l’icône reste fixe.

## Les outils

Les familles de l’accueil sont **Fichiers**, **Dev** et **Notes**. Les autres sont dans **Autres outils**.

### Fichiers

| Adresse | Outil | Rôle |
|---|---|---|
| `#/optimiser` | Optimiser des images | Réduire le poids et la taille de plusieurs images, ou changer leur format. Résultat en ZIP. |
| `#/convertir` | Convertir des images | Changer le format (PNG, JPG, WEBP) sans redimensionner. Une photo HEIC n’est lue que si le navigateur sait la lire (souvent Safari). |
| `#/pdf` | Images en PDF | Assembler des images en un seul PDF, en réordonnant les pages. |
| `#/editeur` | Éditeur d’image | Recadrer, redimensionner, pivoter, régler les couleurs, ajouter un filigrane ou retirer le fond, étape par étape, sur une seule image. |
| `#/ocr` | Texte d’une image (OCR) | Lire le texte d’une photo, d’un scan ou d’une capture (français, anglais). Tout se passe sur l’appareil. Le moteur (Tesseract.js) n’est téléchargé qu’à la première utilisation, puis il marche hors ligne. |
| `#/pdfoutils` | Fusionner / découper des PDF | Assembler plusieurs PDF, ou extraire des pages (`1-3, 5…`). |

### Dev

| Adresse | Outil | Rôle |
|---|---|---|
| `#/json` | JSON | Valider, formater, minifier et trier. Les erreurs sont localisées (ligne / colonne). |
| `#/regex` | Testeur de regex | Correspondances surlignées, groupes, remplacement. Le calcul tourne dans un Worker et s’arrête au bout d’une seconde s’il s’éternise. |
| `#/encodage` | Hash | Empreinte d’un texte ou d’un fichier (MD5, SHA…). |
| `#/base64` | Base64 | Encoder ou décoder du texte, transformer un fichier en data URI, ou retrouver le fichier caché dans un Base64. |
| `#/url` | URL | Encoder / décoder, et découper une adresse (protocole, hôte, chemin, paramètres). |
| `#/jwt` | JWT | Décoder l’en-tête, le contenu et les dates. La signature n’est **pas** vérifiée. Le jeton n’est pas mémorisé. |
| `#/uuid` | UUID | Générer des UUID v4, vérifier le format. |
| `#/qr` | QR code | Texte, lien ou Wi-Fi, à télécharger en PNG ou SVG. Fonctionne hors ligne. La bibliothèque n’est chargée qu’à l’ouverture de l’outil. |
| `#/mdp` | Mots de passe | Générer un mot de passe, estimer sa force, et éventuellement vérifier s’il a déjà fuité. Dans ce dernier cas, seuls les 5 premiers caractères de l’empreinte SHA-1 partent vers haveibeenpwned.com : le mot de passe ne quitte pas la page. |
| `#/couleurs` | Couleurs | Conversion HEX / RGB / HSL, harmonies, contraste d’accessibilité, palette ou pipette depuis une image. |

### Notes (outils)

| Adresse | Outil | Rôle |
|---|---|---|
| `#/carnet` | Note rapide | Écrire une note en deux secondes : elle part dans le carnet. **Ctrl+J** ouvre le panneau des notes partout (sauf déjà dans le carnet). |
| `#/sauvegarde` | Sauvegarde complète | Un seul fichier JSON avec tes notes, pièces jointes, favoris, récents, champs mémorisés et réglages. Les secrets n’y vont jamais (mots de passe, clés, jetons, valeurs qui ressemblent à un JWT). À l’import, tout est vérifié puis fusionné, sans écraser ce qui est plus récent. |

### Réseau

| Adresse | Outil | Rôle |
|---|---|---|
| `#/reseau` | Calculateur réseau IPv4 | Adresse réseau, broadcast, plage d’hôtes, masque, découpage en sous-réseaux (égaux ou VLSM). |
| `#/bases` | Bases & codes | Conversion décimal / binaire / hexadécimal / octal, et entre texte et octets. |
| `#/debit` | Débit & stockage | Temps de transfert d’un fichier, et pourquoi un disque « 1 To » affiche environ 931 Gio. |

### Électronique

| Adresse | Outil | Rôle |
|---|---|---|
| `#/ohm` | Ohm, diviseur & LED | Loi d’Ohm (donne-en deux, il calcule le reste), diviseur de tension, résistance pour LED. |
| `#/resistance` | Résistances | Lire une résistance par ses bandes de couleurs (et l’inverse), montages série / parallèle. |
| `#/circuit` | Simulateur de circuit | Écrire un montage avec `+` (série), `\|` (parallèle) et des parenthèses. Un nombre est une résistance (`330`, `4k7`) ; on peut aussi mettre `led` / `led:vert`, `d` (diode), `c:100n`, `l:10m`, `sw` / `sw:off`, `lamp:47`. Le schéma est dessiné, avec tension, courant et puissance de chaque composant, plus des alertes (LED qui grille, etc.). On peut l’insérer dans une note. |
| `#/esp32` | ESP32 | Brochage filtrable, budget de courant, autonomie sur batterie, passage 5 V → 3,3 V, résistance de LED, ADC et PWM. Les valeurs sont des ordres de grandeur : vérifie la documentation de ta carte. |

Dans une note, un bloc ` ```circuit ` devient un vrai schéma dans l’aperçu, dans une note partagée et dans le PDF. Le bouton **+ Circuit** (à côté de **Dessin**) en insère un.

### Texte & dates

| Adresse | Outil | Rôle |
|---|---|---|
| `#/texte` | Outils de texte | Compteur de mots, casse et slug, tri / dédoublonnage de lignes, rechercher-remplacer. |
| `#/diff` | Comparer deux textes | Lignes ajoutées et supprimées surlignées. |
| `#/dates` | Calculs de dates | Écart entre deux dates, ajouter des jours ou des mois, jour de la semaine, horodatage Unix. |

### Mémo

`#/memo` — **Aide-mémoire** : ports courants, commandes Linux / Cisco / Windows, plages privées, table des masques, formules. Un clic copie une valeur. Les fiches sont aussi trouvables depuis la recherche de l’accueil.

## Le carnet

Le carnet complet est la page `notes.html`. **Ctrl+J** (⌘+J sur Mac) ouvre un panneau de notes depuis l’accueil et les outils.

### Écrire et relier

Les notes sont en Markdown : titres, gras, listes, tâches, tableaux, citations, blocs de code, liens. `[[Titre d’une note]]` crée un lien vers une autre note (si elle n’existe pas encore, un clic la crée). Les notes qui pointent vers celle que tu lis apparaissent dans **Référencé par**.

Les formules `$…$` et `$$…$$` sont rendues avec KaTeX, chargé seulement s’il y a une formule. `\$` écrit un vrai dollar ; le code entre accents graves n’est pas touché.

Tu peux exporter une note en `.md` ou en PDF (vue d’impression, puis « Enregistrer au format PDF »).

La liste du carnet se cherche en plein texte (titre, corps, tags), sans tenir compte des accents ni de la casse. Les résultats sont classés, avec un extrait et le mot trouvé en surbrillance. Depuis la recherche de l’accueil, la section **Notes** propose un lien **tout voir dans le carnet**. Dans le carnet, les flèches et Entrée parcourent les résultats. Un lien `notes.html?q=…` ouvre le carnet déjà filtré.

**Mode lecture** (bouton **Lecture**, aussi dans le menu ⋯ sur téléphone, ou **Ctrl+Maj+L** / ⌘⇧L) : l’éditeur, le séparateur et le bandeau des pièces jointes disparaissent ; l’aperçu prend toute la largeur, avec une longueur de ligne d’environ 70 caractères. Ce choix est mémorisé pour tout le carnet (comme le thème), pas note par note.

### Importer un dossier Markdown

**Importer Markdown** (menu ⋯) ouvre un dossier — un coffre Obsidian, ou simplement un répertoire de fichiers `.md`. Chaque fichier devient une note : le titre vient du frontmatter (`title`), sinon du premier titre `#`, sinon du nom du fichier. Les tags du frontmatter et les `#tags` du texte sont repris, ainsi que les dates si elles sont indiquées.

Les liens `[[Note]]`, `[[Note|alias]]` et `[[Note#titre]]` deviennent des liens internes AVERSE (`[[Note]]`). Les images et PDF du dossier référencés par `![[img.png]]` ou `![](chemin)` sont joints à la note si le format est accepté (PNG, JPG, WebP, GIF, PDF). Les dossiers `.obsidian/` et `.trash/` sont ignorés.

Avant l’import, un aperçu indique le nombre de notes et les titres déjà présents ; tu choisis d’ignorer, de renommer (un numéro est ajouté) ou de remplacer. Un résumé s’affiche ensuite.

### Aperçu et zones réglables

L’aperçu rendu est plus large que la zone d’écriture par défaut. Sur un écran assez large, tu peux déplacer des séparateurs : largeur de la liste, partage entre l’éditeur et l’aperçu, hauteur de la bande du bas (pièces jointes, **Référencé par**, **Notes liées**). Les sections du bas se replient. Les tailles sont mémorisées. Les séparateurs se commandent aussi au clavier (flèches, Début, Fin) ; un double-clic rétablit la taille d’origine.

Sur un écran étroit (environ 820 px et moins), les colonnes s’empilent, les séparateurs horizontaux disparaissent, et les sections restent repliables.

### Barre, sur téléphone comme sur ordinateur

À moins de 800 px de large, la barre du carnet montre **menu**, **← accueil** et **⋯**. Éditeur, Graphe, IA, Synchro (avec un point sur ⋯ en cas d’erreur) et les actions déjà dans ⋯ passent dans ce menu. Les actions d’une note (Exporter .md, PDF, Partager, Modèle, Supprimer) ont aussi leur propre **⋯**.

### Pièces jointes, photo, dessin

Tu peux joindre une image ou un PDF (bouton **+ Joindre**, glisser-déposer ou coller). Limites : 5 Mo par pièce (après compression), 50 Mo au total, 200 pièces. Les photos peuvent être compressées (réglage activé par défaut). Les fichiers restent sur l’appareil ; s’il y a une synchro, ils partent chiffrés dans un second Gist secret, séparé de celui des notes. Un lien de partage de note **n’inclut pas** les pièces jointes.

**photo** (accueil ou carnet) : prendre ou choisir une image, lire le texte sur l’appareil (français + anglais), et en faire une note, avec la photo jointe si tu le veux. « Mettre au propre » par l’IA est optionnel : rien ne part sans un clic, et seulement le texte lu, jamais l’image.

**Dessin** : un tableau blanc plein écran (doigt, stylet avec pression, ou souris), stylo, gomme, quelques couleurs, trois épaisseurs, annuler / rétablir, export PNG. Le dessin est stocké en tracés dans une pièce jointe, affiché en image dans l’aperçu ; un clic le rouvre.

### Modèles

Des modèles intégrés (compte-rendu de TP, fiche de cours, journal de stage, plan d’adressage, dépannage, liste de tâches) et tes propres modèles. Variables : `{{date}}`, `{{heure}}`, `{{jour}}`, `{{année}}`, `{{titre}}`. Tes modèles voyagent avec la sauvegarde et la synchro.

### Graphe

Le bouton **Graphe** montre les notes et leurs liens. On peut grouper par tag ou à la main, choisir une forme et une couleur, filtrer, zoomer (molette, pincement, boutons − / + / tout voir). Un clic sur un nœud ne montre que lui et ses voisins ; un second clic ouvre la note. Si l’IA locale est activée, un bouton **≈ sens** peut afficher des liens suggérés par le sens. Les réglages du graphe sont mémorisés.

### Partager une note

Le bouton **Partager** crée un lien : la note est compressée puis chiffrée, et la clé est mise **après le #** de l’adresse. Cette partie n’est jamais envoyée au serveur. Le lien ouvre `share.html` (lecture seule). On peut importer la note dans son carnet. Option « envoyer la clé à part » : le lien seul ne suffit plus. Au-delà d’environ 8 000 caractères, un avertissement s’affiche ; au-delà d’environ 60 000, mieux vaut un fichier `.md` ou un PDF. Sur téléphone, le bouton peut ouvrir la feuille de partage du système.

### Rappels et conflits

S’il y a au moins 3 notes, ni fichier lié ni synchro, et pas de sauvegarde depuis 14 jours, un rappel propose de sauvegarder. « Plus tard » le cache 3 jours.

Si la même note est modifiée à deux endroits, la version la plus récente reste, l’autre est gardée dans une copie taguée `conflit`. On compare côte à côte (« La mienne » / « L’autre ») puis on garde, on prend l’autre, ou on fusionne.

Une note supprimée laisse une « pierre tombale » pendant 90 jours, pour qu’un autre onglet ou un autre appareil ne la fasse pas revenir.

## Raccourcis clavier

La touche **?** (hors champ de saisie, ou dans une recherche vide) ouvre l’aide. Sur Mac, ⌘ remplace Ctrl. **/** et **?** ne font rien quand tu écris dans un champ, sauf **?** dans une recherche vide.

**Partout (accueil et outils)**

| Raccourci | Action |
|---|---|
| `/` | Aller à la recherche |
| `?` | Cette aide |
| Ctrl+K | Recherche globale (même dans un champ) |
| Ctrl+J | Panneau de notes |
| Clic droit | Copier, envoyer, ajouter au carnet |
| Maj+clic droit | Menu habituel du navigateur |
| Échap | Revenir en arrière |

**Dans un outil**

| Raccourci | Action |
|---|---|
| Ctrl+Entrée | Lancer / recalculer |
| Ctrl+Maj+C | Copier le résultat |
| Échap | Retour à la recherche |

Dans Chrome ou Edge, Ctrl+Maj+C est aussi le raccourci de l’inspecteur : selon le navigateur, l’inspecteur peut passer avant AVERSE. Dans l’appli installée, il ne gêne pas.

**Accueil**

| Raccourci | Action |
|---|---|
| ↑ ↓ | Choisir un résultat |
| Entrée | Ouvrir |
| Ctrl+V | Coller : AVERSE devine l’outil |
| Tab (dans la barre) | Demander à l’IA |

**Carnet**

| Raccourci | Action |
|---|---|
| `/` | Chercher dans les notes |
| Ctrl+K | Recherche globale (outils, notes, mémo) |
| Ctrl+Maj+L | Mode lecture (aperçu en pleine largeur) |
| `?` | Cette aide |
| Échap | Retour à l’accueil (hors champ, hors fenêtre) |

## Apparence

Le lien **thème** en bas de page (ou **apparence** dans le carnet) ouvre une seule fenêtre : le thème et la couleur.

Thèmes : **Défaut**, **Néon**, **Papier** (fond clair), **Terminal**, **Nuit d’orage** (pluie plus dense, éclairs discrets ; aucun éclair si tu as demandé moins d’animations).

La couleur d’accent est **blanche** par défaut. Tu peux choisir violet, rouge, bleu, vert, orange, rose, cyan, jaune, ou n’importe quelle couleur. Une couleur trop sombre (ou trop claire sur Papier) est adaptée pour rester lisible. Un choix déjà enregistré est respecté.

La **pluie** est désactivée par défaut, sauf dans le thème Nuit d’orage. Le lien « pluie : off/on » est en bas de page.

Quelques surprises sans importance : le code Konami affiche des confettis ; taper « pluie » ou « averse » dans la recherche lance une courte averse ; cliquer 5 fois sur le titre AVERSE fait dégouliner les lettres.

Les polices (Big Shoulders Display et JetBrains Mono) sont servies par le site, en local, sans appel à Google Fonts.

## Synchro et sécurité

La synchro est **facultative**. Sans elle, tes notes restent uniquement sur l’appareil. Elle passe par un **Gist secret** de ton compte GitHub. Les notes sont chiffrées **avant** l’envoi : GitHub ne voit que du charabia, pas les titres, pas le contenu, pas le nombre de notes.

### Mise en route

1. Dans le carnet, ouvre **Synchro**, puis **Commencer (premier appareil)**.
2. L’assistant t’envoie créer un jeton GitHub (la case « gist » est déjà cochée). Ne coche rien d’autre. Expiration : « No expiration », ou une date lointaine (il faudra sinon en refaire un). Colle le jeton (il commence souvent par `ghp_`). Un jeton « fine-grained » avec seulement « Gists : Read and write » marche aussi.
3. Choisis un **mot de passe de synchro** (au moins 10 caractères, une petite phrase c’est mieux), différent de celui de GitHub.
4. Crée la **passkey** de cet appareil (empreinte, visage ou code PIN). Elle ne quitte pas l’appareil.
5. Écris le **code de secours** sur papier, maintenant. Il n’est montré qu’une fois. C’est le seul moyen d’ouvrir la copie GitHub si tu perds tous tes appareils ou que tu oublies le mot de passe.

Pour ajouter un téléphone ou un autre ordinateur : sur l’appareil déjà synchronisé, **Synchro → Ajouter un appareil**. Un QR code et un code s’affichent (valables 15 minutes, une seule fois). Sur l’autre appareil : **Synchro → « J’ai déjà la synchro sur un autre appareil »**, scanne ou colle le code, entre le mot de passe, crée la passkey. Le jeton passe dans le code, tu n’as pas à le recopier. Le code seul ne suffit pas : il faut aussi le mot de passe.

Ensuite, la synchro se fait seule : à l’ouverture, au retour sur l’onglet (au plus une fois toutes les 20 secondes), 6 secondes après ta dernière frappe (au plus 60 secondes si tu tapes sans arrêt), et en quittant l’onglet s’il reste des modifications. Si la page reste visible sans rien faire, un coup d’œil toutes les 5 minutes ; rien si elle est cachée. Rien n’est envoyé si rien n’a changé. L’état s’affiche à côté du bouton : synchronisé, reçu d’un autre appareil — fusionné, erreur, verrouillée, appareil retiré.

S’il reste des modifications non envoyées, le navigateur peut demander confirmation avant de fermer la page. Sur téléphone, c’est surtout l’envoi au passage en arrière-plan qui compte.

### Comment ça marche

Une clé tirée au hasard chiffre les notes (AES-256-GCM). Cette clé n’est jamais envoyée en clair. Pour chaque appareil, elle est emballée avec une combinaison du mot de passe (PBKDF2-SHA256, 600 000 tours) **et** du secret de la passkey de cet appareil. Le mot de passe seul ne suffit pas, la passkey seule non plus. Le code de secours a sa propre enveloppe : il ouvre le coffre à lui seul.

Chaque appareil garde, dans ce navigateur : le jeton (droit « gist » seulement), l’identifiant du Gist, et la clé des données sous une forme non exportable. Option **Verrouiller à chaque ouverture** : la clé n’est pas gardée, mot de passe et passkey sont redemandés à chaque fois.

Le Gist s’appelle « AVERSE — carnet chiffré (ne pas modifier à la main) ». Le supprimer arrête la synchro, mais tes notes restent sur chaque appareil. Les pièces jointes voyagent dans un second Gist secret (« AVERSE — pièces jointes »), aussi chiffré.

Jamais de jeton, de mot de passe ou de code dans la console, ni dans la Sauvegarde. Le champ du jeton est masqué.

Avant chaque envoi, AVERSE relit le Gist. Après l’envoi, elle vérifie que personne n’a écrit entre-temps. Sinon elle récupère cette version, fusionne, et renvoie.

La passkey a besoin de l’extension **PRF** de WebAuthn. En pratique : Chrome ou Edge récents (Windows, Android, macOS), Safari sur iOS 18 / macOS 15. Si l’appareil ne sait pas, l’assistant affiche « Synchro impossible sur cet appareil » et rien n’est créé. On peut alors passer par **Sauvegarde** puis **Restaurer**.

### Mot de passe oublié

**Si tu as ton code de secours**

1. Crée un jeton GitHub avec seulement le droit « gist » (même page que pour la mise en route).
2. Dans le carnet, ouvre **Synchro**. Si la synchro n’est pas active sur cet appareil, clique sur **« J’ai perdu mes appareils / mon mot de passe : code de secours »**.
3. Colle le jeton, le code de secours, et choisis un **nouveau** mot de passe (au moins 10 caractères, deux fois).
4. Crée une nouvelle passkey pour cet appareil.

Les anciens appareils devront être ré-ajoutés (leurs passkeys sont liées à l’ancien mot de passe).

**Si tu n’as pas le code de secours**

La copie chiffrée sur GitHub est illisible, par toi comme par n’importe qui. Tes notes restent toutefois sur chaque appareil qui les a déjà.

1. Sur un appareil qui a **toutes** tes notes : **Sauvegarder tout** (menu ⋯ du carnet).
2. Dans **Synchro**, **Désactiver ici**.
3. Recommence une synchro neuve (nouveau mot de passe), et cette fois écris le code de secours sur papier.
4. Au besoin, **Restaurer** la sauvegarde sur un autre appareil, puis ajoute-le par QR code.

Les appareils déjà réglés, s’ils ne sont pas en mode « verrouiller à chaque ouverture », continuent de synchroniser sans redemander le mot de passe. Pour en choisir un nouveau, il faut le code de secours (ou recréer un coffre comme ci-dessus).

### Autres pertes

| Tu perds | Conséquence |
|---|---|
| Un appareil | Les autres continuent. Retire-le : Synchro → appareils → **Retirer**. Si quelqu’un a pu le garder, change aussi le jeton. |
| Ta passkey (réinstallation de Windows, etc.) | Cet appareil ne peut plus ouvrir le coffre (la synchro peut continuer tant que sa clé reste en mémoire). Retire-le, puis réajoute-le depuis un autre appareil (QR) ou avec le code de secours. |
| Tous tes appareils, sans code de secours | La copie GitHub est perdue pour toujours. Fais aussi des sauvegardes de temps en temps. |
| Le jeton GitHub | Il ne donne accès qu’à tes Gists, et le contenu est chiffré. Révoque-le quand même. |

### Jeton GitHub

Pour le changer : crée un nouveau jeton (seulement « gist »), puis dans Synchro → **Changer de jeton**, et révoque l’ancien sur [github.com/settings/tokens](https://github.com/settings/tokens). Une fois l’ancien jeton supprimé, un appareil qui l’avait ne peut plus rien lire ni écrire.

Si GitHub refuse le jeton (erreur 401), AVERSE réessaie une fois après environ 2 secondes, puis affiche un message clair, avec un lien pour créer un jeton et un bouton **Changer de jeton**. Si GitHub envoie une date d’expiration, elle est montrée dans Synchro, avec un bandeau dans les 7 jours qui précèdent.

### Limites et précautions

Sur `gabrealx.github.io`, tous les projets GitHub Pages du même compte partagent le même stockage du navigateur. Un autre projet publié sur cette origine pourrait lire le jeton et le coffre local. Pour une vraie séparation, un domaine personnel (Settings → Pages → Custom domain) est plus sûr, ou ne rien publier d’autre sur ce compte Pages.

GitHub limite le nombre de requêtes par heure. Si la limite est atteinte, AVERSE attend et réessaie plus tard. Les lectures où rien n’a changé (réponse 304) sont légères.

### Autre synchro : un fichier

Le bouton **Fichier** (menu ⋯ du carnet) peut lier le carnet à un fichier `.json` dans un dossier OneDrive, Google Drive ou Dropbox. Disponible dans Chrome ou Edge, sur ordinateur. Le fichier est relu toutes les 5 secondes quand l’onglet est visible. Même fusion que la synchro GitHub (y compris les conflits). Firefox, Safari et le mobile n’ont pas cette fonction : le bouton explique alors d’utiliser **Sauvegarde** puis **Restaurer**.

## Intelligence artificielle

Rien n’est activé par défaut. Deux parties indépendantes.

**Recherche par le sens (locale).** Un modèle multilingue français-anglais (`multilingual-e5-small`) se télécharge une seule fois, seulement quand tu cliques **Activer** (environ 155 Mo, à faire en Wi-Fi). Il tourne dans le navigateur, dans un Worker. Rien de tes notes ne sort. Il sert à retrouver des notes par le sens, à proposer des **Notes liées**, et à préparer « demander à mes notes ». **Désactiver et supprimer le modèle** vide ce téléchargement, sans toucher aux notes.

**Assistant, avec ta clé.** Fournisseurs prévus : Groq (proposé par défaut pour une installation neuve), Google Gemini, Mistral, OpenRouter, ou un service compatible OpenAI (adresse en https, ou localhost). Chaque clé est chiffrée sur l’appareil, et voyage dans le coffre de la synchro si elle est active. Elle n’est jamais mise dans la Sauvegarde. Elle n’est envoyée qu’au fournisseur choisi.

Fonctions : résumer une note, flashcards, expliquer ou écrire une regex, expliquer un JSON, reformuler / corriger, « demander à mes notes » (les extraits sont choisis sur l’appareil, et **seuls eux** partent). Avant chaque envoi, une fenêtre montre où part le texte et le texte exact ; aucun appel sans ton clic.

Accès : bouton **IA** de la barre d’accueil ou du carnet, **Tab** ou préfixe `?` dans la recherche, clic droit, outils JSON et regex.

La langue des réponses se règle (Auto, Français, English). L’interface reste en français. Si le service répond « saturé » (502, 503, 504), la même requête est réessayée deux fois ; un quota dépassé (429) ne l’est pas. Hors ligne, l’assistant par clé ne part pas ; la recherche locale, elle, continue de marcher.

## Hors-ligne et cache

Un service worker (`sw.js`) fait fonctionner le site sans réseau. Le cache actuel des fichiers de l’appli s’appelle `averse-v30`.

- Les pages HTML sont d’abord cherchées sur le réseau (pour voir une nouvelle version tout de suite si tu es en ligne), et prises dans le cache si tu es hors ligne.
- Le reste est d’abord pris dans le cache, puis mis à jour en arrière-plan.
- L’OCR (~11 Mo), le moteur d’IA locale, KaTeX, la bibliothèque PDF et le QR code **ne sont pas** téléchargés à l’installation. Ils le sont à la première utilisation, dans des caches à part (`averse-ocr-1`, `averse-ai-1`, `averse-vendor-1`, plus `transformers-cache` pour le modèle), qui survivent aux mises à jour du site.

Ce nom de cache (`averse-v30`) **est** le numéro de version d’AVERSE : c’est le même que le tag Git, la Release GitHub, et la version indiquée dans un ticket **Signaler**. Il n’y a plus de chaîne figée à tenir à jour dans `js/feedback.js`.

À chaque nouvelle version, on change ce nom dans `sw.js` (`averse-v29` → `averse-v30`, etc.). Un nouveau fichier utilisé hors ligne doit aussi être ajouté à la liste `ASSETS`.

Quand un nouveau service worker est prêt (à l’ouverture, au retour sur l’onglet, ou environ toutes les 30 minutes), un bandeau **Nouvelle version disponible · Recharger** s’affiche. Recharger enregistre d’abord une note en cours de frappe, puis active le nouveau service worker et recharge la page, une seule fois. GitHub Pages peut aussi garder un court instant l’ancien `sw.js`.

AVERSE ne supprime que ses propres caches (ceux dont le nom commence par `averse-`), pour ne pas toucher aux autres projets du même compte GitHub Pages.

## Stockage

Le lien **stockage** (pied de page, menu ⋯ du carnet, ou la palette Ctrl+K) ouvre un panneau : l’espace utilisé sur l’appareil, la taille des notes et des pièces jointes, et celle de chaque cache (appli, bibliothèques, OCR, modèle IA). On peut vider **uniquement** les caches lourds, après confirmation — jamais les notes ni les pièces jointes. Un bouton permet de demander un stockage persistant (`navigator.storage.persist`), pour que le navigateur évite d’effacer le site s’il manque de place.

**Dans le navigateur (localStorage), entre autres :**

- `noxe-notes` : les notes
- `averse-fav`, `averse-recent` : favoris et récents
- `averse-in` : dernières valeurs des champs d’outils
- `averse-theme`, `averse-accent`, `averse-rain`, `averse-split`, `averse-graph`, `averse-read` (mode lecture du carnet)
- `averse-tpl` : tes modèles de note
- `averse-att` : la liste des pièces jointes (les fichiers sont dans IndexedDB)
- `averse-cloud` : identifiant du Gist, jeton, appareil — **jamais exporté** dans la Sauvegarde
- `averse-ai` : réglages IA (sans la clé)
- `averse-ai-sec` : clé d’API chiffrée
- `noxe-sync` : état de la synchro par fichier

**IndexedDB :**

- `averse` : fichier lié (synchro par fichier) et clé de synchro non exportable
- `averse-att` : contenu des pièces jointes
- `averse-ai` : vecteurs des notes et clé d’appareil pour l’IA

**Caches :** `averse-v30` (l’appli), `averse-share` (contenu partagé en attente, vidé dès qu’il est lu), `averse-ocr-1`, `averse-ai-1`, `averse-vendor-1`, `transformers-cache`.

La Sauvegarde complète reprend notes, pièces jointes, favoris, récents, champs d’outils (sans secrets), thème, couleur, pluie et modèles. Elle ne reprend pas le jeton GitHub, les clés d’IA, ni les réglages de la synchro.

## Structure des fichiers

```
index.html          accueil, recherche, pages d’outils, « Autres outils »
notes.html          le carnet complet
share.html          lecture d’une note partagée (aucun accès réseau)
tests.html          suite de tests dans le navigateur
sw.js               hors-ligne, réception des partages
manifest.json       installation, raccourcis, « Ouvrir avec », partage
icon.svg, icons/    icônes (y compris « maskable » 192 et 512)
fonts/              JetBrains Mono et Big Shoulders Display (woff2, OFL)
css/                base, accueil, outils, carnet, IA, circuit, polices…
js/
  core.js           petites fonctions communes
  app.js            accueil : recherche, favoris, récents, collage, dépôt, routage
  detect.js         devine ce qui a été collé
  search.js         recherche plein texte des notes et du mémo
  panel.js          panneau de notes Ctrl+J
  keys.js           raccourcis et aide « ? »
  ctxmenu.js        menu clic droit
  backup.js         sauvegarde complète
  theme.js, accent.js, rain.js, eggs.js, pwa.js, wco.js, feedback.js, data.js, storage.js, md-import.js
  notes.js, notes-page.js, notes-graph.js, notes-tpl.js, notes-att.js, notes-share.js
  split.js          séparateurs du carnet
  md.js, math.js, attach.js, draw.js, photo.js, conflict.js
  vault.js, cloud.js
  ai.js, ai-bar.js, ai-notes.js, ai-worker.js, ai-mark.js
  circuit-core.js
  tools/            un fichier par famille d’outils (base.js est le moteur)
  vendor/           KaTeX, pdf-lib, qrcode, Tesseract, Transformers.js
.github/ISSUE_TEMPLATE/  modèles de tickets (bug, idée, demande)
.nojekyll           pour que GitHub Pages ne retraite pas le site avec Jekyll
```

## Lancer en local

Il faut un petit serveur (le service worker, les Workers et la crypto ne marchent pas en `file://`) :

```
python3 -m http.server 8000
```

Puis ouvre [http://localhost:8000](http://localhost:8000).

## Tests

Ouvre `tests.html` **via le serveur** (ou en ligne sur le site). Il y a aujourd’hui **236** tests. Vert = réussi, rouge = vrai problème, gris = « ignoré : non disponible sur ce navigateur » (une API absente, jamais pour cacher un résultat faux).

`tests.html?only=Graphe` ne lance que les tests dont le nom contient ce mot. On peut enchaîner plusieurs mots avec `|`.

Les tests rangent une copie de tes notes et réglages avant de commencer, et la remettent à la fin — aussi si tu quittes la page en cours de route. Ils utilisent une base IndexedDB et une clé de synchro à part, et un faux GitHub : aucun accès réseau réel.

Ce dépôt ne contient pas de configuration Playwright. La suite livrée avec le projet est `tests.html`.

## Publier une mise à jour

Le site est servi par GitHub Pages, depuis la branche `main`, dossier `/` (racine du dépôt), à [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/).

**Un seul numéro de version.** Le numéro que l’on voit sur GitHub, le nom du cache du service worker, le tag et la Release sont la même chose. Exemple : la version 30, c’est le cache `averse-v30`, le tag `v30`, et une Release GitHub intitulée « AVERSE v30 ». La version affichée dans **Signaler** est lue automatiquement depuis ce nom de cache.

1. Travaille sur une branche, à partir de `main`.
2. Si tu changes des fichiers de l’appli, augmente le nom du cache dans `sw.js` (`averse-v30` → `averse-v31`, etc.). Ajoute tout nouveau fichier nécessaire hors ligne dans la liste `ASSETS`.
3. Ouvre une pull request vers `main`, titrée « AVERSE v31 » (ou le numéro suivant).
4. C’est le propriétaire du dépôt qui fusionne. Ne pas fusionner à la place.
5. Crée une Release GitHub **en brouillon** pour le même numéro, sans la publier tout de suite :

```
gh release create v31 --draft --target main --title "AVERSE v31" --notes "…"
```

Si la Release est créée **avant** la fusion, vise la branche de la version (`--target v31`) plutôt que `main`, pour que le tag ne pointe pas encore sur l’ancienne version.

6. Après la fusion, publie la Release. GitHub Pages republie le site. Les visiteurs voient le bandeau **Nouvelle version disponible · Recharger**.

## Ajouter un outil

Dans le fichier de sa famille (ou un nouveau fichier, à ajouter dans `index.html` et `sw.js`) :

```
NOXE.register({ key:'monoutil', cat:'dev', title:'Mon outil', desc:'Ce qu\'il fait.',
                words:'mots pour la recherche', input:'id_du_champ_principal',
                run(panel){ panel.innerHTML = '...'; } });
```

La recherche le trouve, et la page existe à `#/monoutil`. Les familles sont la liste `NOXE.cats` dans `js/tools/base.js` ; celles de `NOXE.main` sont sur l’accueil, les autres dans « Autres outils ». Options utiles : `image:true` / `multi:true`, `accept` et `hint`, `mem:false` (ne rien mémoriser). Pour Ctrl+Entrée et Ctrl+Maj+C : `data-main` sur le bouton principal, `data-result` sur le résultat, ou `NOXE.setResult(…)`.

## Signaler un problème

Le lien **signaler / suggérer** (pied de page, carnet, ou la recherche « signaler ») ouvre un ticket GitHub prérempli (bug, idée ou demande) sur le dépôt [GabRealX/averse](https://github.com/GabRealX/averse). Rien ne part tant que tu ne valides pas sur GitHub (il faut un compte). Les infos techniques, si tu les joins, ne contiennent pas tes notes, tes jetons ni l’adresse complète de la page. La version indiquée est celle du cache du service worker (par exemple `v30 (cache averse-v30)`).
