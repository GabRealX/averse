# AVERSE — documentation

AVERSE est une boîte à outils et un carnet de notes en HTML, CSS et JavaScript. Tout marche dans le navigateur, même hors ligne. Une synchro chiffrée, facultative, peut passer par un petit serveur (dossier `server/`, Cloudflare Worker + D1). L’appli est en ligne à [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/), le dépôt est [GabRealX/averse](https://github.com/GabRealX/averse). Le code est sous licence MIT (voir [LICENSE](LICENSE), Gabriel Muller / GabRealX, 2026).

Cette page décrit ce qui existe réellement dans le code aujourd’hui. Pour une présentation courte, voir [README.md](README.md).

## Sommaire

- [Ouvrir et installer](#ouvrir-et-installer)
- [Accueil](#accueil)
- [Les outils](#les-outils)
- [Le carnet](#le-carnet)
- [Raccourcis clavier](#raccourcis-clavier)
- [Apparence](#apparence)
- [Synchro et sécurité](#synchro-et-sécurité)
- [Déployer le serveur de synchro](#déployer-le-serveur-de-synchro)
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

L’adresse de l’appli est [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/). C’est une appli web installable (PWA). Le plus simple : **Réglages → Installer l’app**.

- Chrome, Edge, Android : la ligne ouvre directement la fenêtre d’installation du navigateur (événement `beforeinstallprompt`). Le petit bouton **Installer** de la barre apparaît aussi dans ce cas.
- iPhone / iPad (Safari) : Safari n’a pas de bouton d’installation pour les sites. La ligne explique le geste : **Partager** (le carré avec une flèche) → **Sur l’écran d’accueil** → **Ajouter**.
- Autre navigateur, ou installation pas encore proposée : la ligne dit où chercher dans le menu du navigateur. Firefox sur ordinateur ne sait pas installer, mais le site marche quand même hors ligne.
- Déjà installée (ouverte depuis l’icône) : la ligne disparaît.

Le manifeste (`manifest.json`) déclare l’affichage `standalone`, les icônes 192 et 512 px (normales et *maskable*), et `start_url` / `scope` relatifs (`./index.html`, `./`) : sur GitHub Pages ils valent `/averse/index.html` et `/averse/`.

Une fois installée :

- des raccourcis ouvrent directement JSON, les outils PDF, l’optimisation d’images, le QR code, ou le carnet ;
- sur ordinateur (Chrome ou Edge), **Ouvrir avec** peut envoyer un PDF, une image, un `.json` ou un fichier texte vers AVERSE ;
- sur Android, **Partager vers AVERSE** envoie un texte, un lien, une image ou un PDF dans une nouvelle note (tag « partage »). Safari sur iPhone ne gère pas cette cible de partage : on peut copier-coller, ou ouvrir le carnet et coller.

Le titre AVERSE reste en haut de l’accueil. Le pied de page n’affiche des liens que s’il y en a dans `js/data.js` (la liste est vide : pas de faux comptes de plateformes).

## Accueil

L’accueil est une recherche. On y voit le grand titre **AVERSE**, la barre (recherche et IA), le bouton **+ Nouvelle note** (ouvre le carnet sur une note neuve, en 1 clic), tes **notes récentes** (les 4 dernières modifiées ; les notes d’exemple non touchées n’y sont pas), puis tes outils **récents** (jusqu’à 6, hors favoris) et tes **favoris**. La barre du haut mène aux **Autres outils**, au **Carnet** et à la **Synchro** (ouvre directement le panneau dans le carnet). Une section vide est cachée. S’il n’y a pas encore de favori, un court conseil l’explique.

Tape quelques lettres (« jsn », « fusion pdf », « qr »…). **Entrée** ouvre le meilleur résultat, ↑ et ↓ pour choisir. Les notes du carnet et les fiches de l’aide-mémoire apparaissent aussi dans les résultats. **Ctrl+K** (⌘+K sur Mac) remet le curseur dans la recherche ; depuis une autre page, ça ramène à l’accueil.

Pour épingler un outil : l’étoile sur sa carte, en haut de sa page, ou un appui long / clic droit. Favoris et récents sont mémorisés dans le navigateur.

**Collage malin** : colle (Ctrl+V) sur l’accueil un JSON, un JWT, une URL, une couleur (`#ff8800`), un horodatage, un UUID, du Base64, une IP, un hash ou une image : l’outil qui convient est proposé.

**Glisser-déposer** un fichier n’importe où : un PDF ouvre les outils PDF, une image propose d’optimiser, convertir, éditer, lire le texte ou mettre en PDF, un autre fichier propose hash ou Base64.

Chaque outil a une adresse (`index.html#/json`, `#/regex`, `#/pdfoutils`…) : on peut la mettre en marque-page, le bouton Retour du navigateur marche. **Échap** revient à la recherche.

Les champs se souviennent de leur dernière valeur, sauf les mots de passe, les clés et les très gros textes. Les résultats ont un bouton copier. En haut de chaque outil, **→ Envoyer vers…** envoie le résultat vers un autre outil ; sa première ligne, **Carnet (nouvelle note)**, crée une note avec les entrées et les résultats. Dans un outil, l’action principale reste visible (ex. **Copier** pour JSON) ; les actions plus rares sont dans un petit **⋯**.

**Autres outils** (`#/autres`, page « Tous les outils ») liste **tous** les outils, rangés par famille : Fichiers & images en tête, puis Dev, Notes, Réseau, Électronique, Texte & dates, Mémo. Ils restent trouvables par la recherche. (v33 : jusqu’ici, cette page n’affichait que les 4 dernières familles. Depuis la v13, l’accueil ne montre plus que Récents et Favoris, si bien que les outils Fichiers, Dev et Notes n’étaient plus listés nulle part.)

Pendant une attente d’IA, un petit indicateur animé (un X qui se transforme en « ? », puis en d’autres formes) s’affiche à côté du statut. Si le système demande moins d’animations, l’icône reste fixe.

## Les outils

Tous les outils sont listés dans **Autres outils** (`#/autres`), par famille : **Fichiers & images**, **Dev**, **Notes**, **Réseau**, **Électronique**, **Texte & dates**, **Mémo**.

### Fichiers

| Adresse | Outil | Rôle |
|---|---|---|
| `#/optimiser` | Optimiser des images | Réduire le poids et la taille de plusieurs images, ou changer leur format. Résultat en ZIP. |
| `#/convertir` | Convertir des images | Changer le format (PNG, JPG, WEBP) sans redimensionner. Une photo HEIC n’est lue que si le navigateur sait la lire (souvent Safari). |
| `#/pdf` | Images en PDF | Assembler des images en un seul PDF, en réordonnant les pages. |
| `#/editeur` | Éditeur d’image | Recadrer, redimensionner, pivoter, régler les couleurs, ajouter un filigrane ou retirer le fond, étape par étape, sur une seule image. |
| `#/ocr` | Texte d’une image (OCR) | Lire le texte d’une photo, d’un scan ou d’une capture (français, anglais). Tout se passe sur l’appareil. Le moteur (Tesseract.js) n’est téléchargé qu’à la première utilisation, puis il marche hors ligne. |
| `#/transcrire` | Transcription | Audio ou vidéo (un cours, un mémo) → texte. Glisser un fichier, ou enregistrer au micro. Par défaut Whisper sur l’appareil (modèle léger ou meilleur, français, ou une autre langue, ou Auto). WebGPU si le navigateur le peut, sinon le processeur. Les longs fichiers sont lus par morceaux de 30 s. On peut afficher les repères de temps, copier, télécharger un `.txt` ou un `.srt`, ou enregistrer une note. **→ Envoyer vers…** envoie le texte vers un autre outil. Si une clé Groq, Mistral, OpenAI ou Gemini est déjà enregistrée, on peut envoyer l’audio à ce service à la place : rien ne part sans un clic. |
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

À moins de 800 px de large, la barre du carnet montre **menu**, **← accueil** et **⋯**. Éditeur, Graphe, IA, Synchro (avec un point sur ⋯ en cas d’erreur) et les actions déjà dans ⋯ passent dans ce menu. Les actions d’une note (Exporter .md, PDF, Partager, Modèle, Supprimer) ont leur propre **⋯**, sur téléphone comme sur ordinateur. Dans la liste, **+ Nouvelle note** crée une note vide ; la petite flèche **▾** à côté propose les modèles et **Photo → note**. Sur téléphone, la liste se referme dès que la note est créée. Le menu ⋯ de la barre contient **Réglages** (style, stockage, signaler…).

### Pièces jointes, photo, dessin

Tu peux joindre une image ou un PDF (bouton **+ Joindre**, glisser-déposer ou coller). **Dessin**, **Circuit** et le réglage de compression sont dans le petit **⋯** à côté. Limites : 5 Mo par pièce (après compression), 50 Mo au total, 200 pièces. Les photos peuvent être compressées (réglage activé par défaut). Les fichiers restent sur l’appareil ; s’il y a une synchro, ils partent chiffrés vers le serveur (dans le quota de 50 Mo par personne, notes comprises). Un lien de partage de note **n’inclut pas** les pièces jointes.

**photo** (accueil ou carnet) : prendre ou choisir une image, lire le texte sur l’appareil (français + anglais), et en faire une note, avec la photo jointe si tu le veux. « Mettre au propre » par l’IA est optionnel : rien ne part sans un clic, et seulement le texte lu, jamais l’image.

**Dessin** : un tableau blanc plein écran (doigt, stylet avec pression, ou souris), stylo, gomme, quelques couleurs, trois épaisseurs, annuler / rétablir, export PNG. Le dessin est stocké en tracés dans une pièce jointe, affiché en image dans l’aperçu ; un clic le rouvre.

### Tiroir Contenu

Le bouton **Contenu** (barre du haut à l’accueil, barre du carnet sur un grand écran, ou **⋯ → Contenu** sur téléphone) et le raccourci **Ctrl+Espace** ouvrent un tiroir, depuis l’accueil, un outil ou le carnet. On y voit **tout ce qui est vraiment gardé** : les notes du carnet, et les images, PDF et dessins joints à une note. Une transcription enregistrée dans le carnet apparaît ici comme une note : on peut l’ouvrir, ou l’envoyer vers un autre outil. Grille ou liste, recherche, filtre par type (ou par note, à gauche), tri par date, nom ou taille, aperçu, et la place utilisée.

Actions : ouvrir la note, ouvrir ou télécharger le fichier, **Envoyer vers…** un outil (la même idée que dans un outil), renommer, supprimer (une confirmation, et la synchro est prévenue). Un dessin se modifie dans le carnet.

Un fichier seulement déposé dans un outil (optimiser une image, fusionner un PDF, calculer un hash…) **n’est pas gardé** : il n’apparaît pas ici. Il n’y a pas de deuxième espace de stockage : ce sont les mêmes notes et les mêmes pièces jointes qu’avant.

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
| Ctrl+Espace | Tiroir Contenu (notes, images, PDF, dessins) |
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
| Ctrl+Espace | Tiroir Contenu |
| Ctrl+K | Recherche globale (outils, notes, mémo) |
| Ctrl+Maj+L | Mode lecture (aperçu en pleine largeur) |
| `?` | Cette aide |
| Échap | Retour à l’accueil (hors champ, hors fenêtre) |

## Apparence

Tous les réglages sont dans **une seule fenêtre, Réglages** : le lien en bas de l’accueil, ou **⋯ → Réglages** dans le carnet. On y trouve le **style** (1 clic), la synchro, la sauvegarde, le stockage, la pluie, les raccourcis, l’assistant IA et « signaler ».

Trois **styles** (les identifiants enregistrés ne changent pas : `chaude`, `encre`, `classique`) :

- **Nuit chaude** (par défaut) : fond brun charbon, texte crème, boutons laiton, texte en casse normale. Plat, sans lueur.
- **Papier encre** : fond papier, texte encre, titres en serif, boutons terre cuite. Plat.
- **Classique** : l’ancien AVERSE, noir, police à chasse fixe, majuscules espacées, coins carrés tant qu’on n’en choisit pas d’autres.

**Couleur et autres thèmes…** (dans Réglages) ouvre la fenêtre **Apparence** : les trois styles, les autres thèmes, la couleur d’accent, et les **coins**.

Les autres thèmes : **Néon** (noir et une seule couleur forte, sans halo), **Terminal** (fond noir, texte vert, police à chasse fixe), **Nuit d’orage** (ardoise, pluie plus dense, éclairs discrets ; aucun éclair si tu as demandé moins d’animations).

Les **coins** se choisissent à part, et s’appliquent à tous les styles :

- **Carrés** : pas d’arrondi.
- **Arrondi** : `border-radius` classique (courbe G1).
- **Continu** : `corner-shape: squircle` quand le navigateur le connaît (Chrome / Edge récents). La courbe se raccorde au côté sans cassure (G2). Sinon, c’est le même arrondi que « Arrondi ».

Rien à télécharger. Sans choix enregistré, Nuit chaude et Papier encre restent en Continu (comme avant), et les autres styles restent carrés. Le réglage est mémorisé dans `averse-corners` (`none`, `g1` ou `g2`) et dans la Sauvegarde.

Un ancien réglage est repris tout seul : **Papier** devient **Papier encre** ; l’ancien **Défaut** (jamais enregistré) donne le nouveau défaut, Nuit chaude. Pour retrouver l’ancien look : Réglages → **Classique**. Les vieilles sauvegardes sont converties de la même façon à l’import.

Sans couleur choisie, chaque style a sa teinte (crème, encre brune, blanc pour Classique). Une couleur choisie remplace aussi celle des boutons. Tu peux choisir violet, rouge, bleu, vert, orange, rose, cyan, jaune, ou n’importe quelle couleur. Une couleur trop sombre (ou trop claire sur Papier encre) est adaptée pour rester lisible. Un choix déjà enregistré est respecté.

La **pluie** est désactivée par défaut, sauf dans le thème Nuit d’orage. Elle se règle dans **Réglages → Pluie**.

Quelques surprises sans importance : le code Konami affiche des confettis ; taper « pluie » ou « averse » dans la recherche lance une courte averse ; cliquer 5 fois sur le titre AVERSE fait dégouliner les lettres.

Les polices (Big Shoulders Display et JetBrains Mono) sont servies par le site, en local, sans appel à Google Fonts.

**Petits écrans (v33).** Sur un téléphone comme l’iPhone SE, les barres du navigateur (en haut et en bas sous Safari) mangent une partie de l’écran. Depuis la v33 (`css/fit.css`, `js/fit.js`) :

- toutes les fenêtres et tous les menus se limitent à la hauteur **vraiment visible** (`100dvh`, repli `100vh`) moins les zones sûres (`env(safe-area-inset-*)`, encoche et barre d’accueil) ;
- leur contenu défile, et la rangée de boutons du bas (Enregistrer, Fermer…) reste collée en bas, toujours visible ;
- un menu ouvert (⋯ du carnet, pièces jointes, Envoyer vers…) est raccourci à la place qui reste sous lui, et défile ;
- sous 480 px, les grilles libellé / champ passent sur une colonne (Réglages IA : la case à cocher garde son texte, les boutons passent à la ligne au lieu de se chevaucher) ;
- un mot ou un lien très long (ex. `![image.webp](att:…)`) passe à la ligne dans l’éditeur et dans l’aperçu.

Vérifié automatiquement à 375×667, 320×568 et 375×548 (iPhone SE avec les barres Safari) : aucun contrôle hors écran ou inatteignable, aucun chevauchement, pas de défilement horizontal.

## Synchro et sécurité

La synchro est **facultative**. Sans elle, tes notes restent uniquement sur l’appareil, et l’appli marche toujours hors ligne. Quand elle est active, tes notes voyagent **déjà chiffrées** vers un petit serveur à toi (un Cloudflare Worker). Le serveur ne voit que des blobs opaques, un numéro de version, une date et une taille — pas tes titres, pas tes textes, pas tes fichiers.

Chaque compte a droit à **50 Mo** (notes + pièces jointes, chiffrées). Au-delà, l’envoi s’arrête avec le message « Espace plein : 50 Mo par compte » ; tes notes restent sur l’appareil. L’espace utilisé s’affiche dans **Synchro** (« 1,2 Mo / 50,0 Mo »). Un code d’invitation à usage unique est obligatoire pour créer un compte (c’est toi, l’admin, qui les crées).

### Mise en route

1. Déploie d’abord le serveur (voir [plus bas](#déployer-le-serveur-de-synchro)), ou lance-le en local pour tester (`cd server && npm i && npm run dev`).
2. Dans le carnet, ouvre **Synchro**. Dans le champ avancé, indique l’adresse du serveur (par exemple `https://averse-sync.toncompte.workers.dev`, ou `http://127.0.0.1:8788` en local).
3. **Créer un compte avec un code d’invitation**, puis enregistre une **passkey** (empreinte, visage ou code PIN).
4. Écris tout de suite le **code de secours** quelque part de sûr. Il n’est montré qu’une fois en clair. C’est lui qui te permet de retrouver tes notes si tu perds tes passkeys.

**Les 3 notes d’exemple** (Bienvenue, Liens, Graphe) d’un carnet neuf ne sont jamais envoyées tant que tu ne les modifies pas. Quand un nouvel appareil se connecte à un compte qui a déjà des notes, il retire ses propres exemples non modifiés (sans marqueur de suppression) : ils ne se mélangent pas à tes vraies notes. Un exemple que tu as modifié devient une note normale et part avec les autres.

Pour te reconnecter plus tard : **Se connecter avec une passkey**.

### Ajouter un appareil (QR)

Sur un appareil déjà connecté : **Synchro → Ajouter un appareil (QR)**. Un QR et un texte (`AVERSEPAIR:…`) s’affichent, valables **5 minutes**. Sur le nouvel appareil : scanne le QR avec l’appareil photo (il ouvre le carnet directement), ou **Synchro → J’ai un QR d’appairage** et colle le texte.

1. Les deux écrans montrent un **code à 6 chiffres** (par exemple `179 095`). Compare-les.
2. S’ils sont identiques : **C’est le même code** sur l’appareil déjà connecté.
3. Puis **Continuer** sur le nouvel appareil, qui enregistre sa propre passkey. Il reçoit ensuite toutes les notes et les pièces jointes. Ses notes d’exemple non modifiées disparaissent.

Sécurité : les deux appareils font un échange de clés éphémère (ECDH P-256) ; la clé maître passe chiffrée par le secret partagé, le serveur ne la voit jamais en clair. Le code à 6 chiffres dépend des deux clés publiques : si quelqu’un s’interposait, les codes seraient différents. Un seul appareil peut rejoindre un appairage ; seul cet appareil (qui a reçu un secret au moment de rejoindre) peut récupérer la clé, une seule fois. Quelqu’un qui aurait seulement photographié le QR ne peut donc rien en faire.

### Comment ça marche

Une **clé maître** tirée au hasard chiffre chaque note (AES-256-GCM) avant l’envoi. Cette clé n’est jamais envoyée en clair.

- Si le navigateur et l’authentificateur supportent l’extension WebAuthn **PRF**, la clé maître est enveloppée par un secret issu de la passkey.
- Sinon, elle reste sur l’appareil sous une forme **non extractible**, et on s’appuie sur le QR d’appairage et le code de secours.
- Le code de secours a sa propre enveloppe, stockée chiffrée sur le serveur.

**PRF, en pratique (2026) :** l’API est présente dans Chrome / Edge 133+, Firefox 139+ et Safari 18+. Il faut aussi que le système et la passkey suivent : macOS 15+ et iOS 18+ (iCloud Keychain), Windows 11 après la mise à jour de février 2026 (Chrome 147+ / Firefox 148+), Android surtout via Chrome. Un appareil sans PRF reste utilisable (clé locale + QR + code de secours).

L’envoi est **différé** (environ 2 secondes après la dernière modification), et la synchro se relance à l’ouverture, au retour sur l’onglet et toutes les 5 minutes. Ouvrir ou relire une note ne déclenche aucune requête. La synchro est **par note** : chaque note a sa version, donnée par le serveur. On ne récupère que ce qui a changé depuis la dernière fois, dans l’ordre où le serveur l’a reçu (une note écrite hors ligne hier et envoyée aujourd’hui arrive donc bien), par pages. En cas d’édition des deux côtés, les deux versions sont gardées, l’ancienne en copie avec le tag « conflit » (comme pour le fichier lié). Les suppressions sont des marqueurs. Les modèles de note voyagent aussi.

Les **pièces jointes** partent chiffrées (5 Mo maximum chacune, comme dans le carnet), une par requête, et sont écrites dans le stockage local des autres appareils dès la synchro suivante : elles s’affichent même hors ligne ensuite. Supprimer une pièce jointe la retire aussi des autres appareils et libère la place sur le serveur. **Réglages de l’IA (v33).** Les clés d’IA et les réglages de l’assistant (fournisseur, modèle choisi, adresse d’un service compatible, langue des réponses, case « ne plus demander ») voyagent aussi. Ils forment un seul élément `settings-ai` (type `meta`), **chiffré sur l’appareil avec la clé maître** comme une note : le serveur ne voit qu’un bloc illisible. La dernière modification gagne, séparément pour les clés et pour les réglages. Une saisie locale reste toujours plus récente que la dernière version reçue, même si les horloges des deux appareils sont décalées. Restent propres à chaque appareil : la recherche par le sens (modèle local) et son index, et une adresse `http://localhost…` (un service lancé sur ce PC ne veut rien dire sur le téléphone). Un réglage changé depuis l’accueil part à la prochaine synchro du carnet (au plus tard à son ouverture). Le serveur n’a pas changé pour ça.

**Hors ligne.** Sans réseau, l’indicateur affiche **Hors ligne · envoi en attente** (pas d’erreur) ; tout reste enregistré sur l’appareil. Au retour du réseau, l’envoi part tout seul.

### Perte de passkey

**Si tu as le code de secours** : sur le nouvel appareil, **Synchro → J’ai un code de secours**, colle le code, puis enregistre une nouvelle passkey.

**Si tu as encore un appareil connecté** : ajoute le nouvel appareil par QR, même sans le code de secours.

**Si tu n’as plus aucun appareil, ni le code de secours** : la copie sur le serveur est illisible, par toi comme par quiconque. Tes notes restent sur chaque appareil qui les a déjà. Fais aussi des **Sauvegardes** de temps en temps.

### Inviter un proche

1. Avec le serveur qui tourne, exécute `cd server && npm run invite` (en local), ou `curl` vers `https://ton-serveur/admin/invites` avec l’en-tête `Authorization: Bearer` suivi du secret d’invitation.
2. Donne le code (il ressemble à `AVERSE-…`, une seule utilisation, 14 jours par défaut).
3. La personne ouvre **Synchro**, indique l’adresse du serveur, crée son compte avec ce code, et écrit son propre code de secours.

Chaque personne a son propre compte, isolé, et son propre quota de 50 Mo.

### Importer depuis GitHub (ancienne synchro)

L’ancienne synchro par **Gist secret** n’apparaît plus à l’ouverture de Synchro. Pour récupérer ton ancien carnet : **Synchro → Importer depuis GitHub** (depuis l’écran d’accueil, ou une fois connecté au nouveau serveur — c’est mieux, l’import part alors tout de suite sur le serveur).

- **Cas habituel** : colle ton **jeton GitHub** (droit « gist ») et le **code de secours de l’ancienne synchro** (32 caractères). L’adresse du Gist est facultative : le carnet AVERSE de ton compte GitHub est retrouvé tout seul.
- Si l’ancienne synchro est encore **active et déverrouillée** sur ce navigateur, il n’y a rien à saisir. Si elle est verrouillée, son mot de passe (avec la passkey de cet appareil) suffit aussi. Le mot de passe seul, sur un autre appareil, ne suffit pas : c’était déjà le cas avant.

L’import ramène les notes, les suppressions, les modèles, la liste des pièces jointes **et leurs fichiers** (lus dans le 2ᵉ Gist), et les clés d’IA (gardées sur cet appareil). Le résumé dit combien de notes et de pièces jointes sont arrivées. Le Gist n’est **ni modifié ni supprimé** : l’import ne fait que des lectures. Si l’ancienne synchro était active ici, elle est arrêtée sur cet appareil après l’import (pour n’avoir qu’une synchro). Tu pourras supprimer les Gists toi-même sur GitHub quand tout est bien arrivé. L’ancien code Gist reste dans l’appli le temps de cette migration.

### Autre synchro : un fichier

Le bouton **Fichier** (menu ⋯ du carnet) peut lier le carnet à un fichier `.json` dans un dossier OneDrive, Google Drive ou Dropbox. Disponible dans Chrome ou Edge, sur ordinateur. Le fichier est relu toutes les 5 secondes quand l’onglet est visible. Même fusion (y compris les conflits). Firefox, Safari et le mobile n’ont pas cette fonction : le bouton explique alors d’utiliser **Sauvegarde** puis **Restaurer**.

## Déployer le serveur de synchro

Le code est dans le dossier `server/` du dépôt. Il est **déployé** sur le compte Cloudflare gratuit de Gabriel : `https://averse-sync.gabmulr17.workers.dev`. Cette adresse est la valeur par défaut du champ « Adresse du serveur » dans Synchro : il n’y a rien à taper. Les secrets (`INVITE_SECRET`, `SESSION_SECRET`) ne sont pas dans le dépôt : ils sont dans le Worker et dans un fichier privé de la machine de travail.

### Choix du stockage

On utilise **D1** (base SQL de Cloudflare) pour les comptes, les sessions et les blobs chiffrés découpés en morceaux. Pas de carte bancaire : D1 est inclus dans le plan **Workers Free**. Limites utiles (doc officielle, décembre 2026) :

- Workers Free : 100 000 requêtes / jour, 10 ms de CPU par appel — [Limits](https://developers.cloudflare.com/workers/platform/limits/)
- D1 Free : 5 Go au total, **500 Mo par base**, 10 bases, 5 millions de lectures et 100 000 écritures par jour — [Pricing](https://developers.cloudflare.com/d1/platform/pricing/), [Limits](https://developers.cloudflare.com/d1/platform/limits/) (un morceau fait au plus 2 Mo ; on passe par des paramètres liés, parce qu’une requête SQL est limitée à 100 Ko)
- KV Free : seulement 1 000 écritures / jour, trop juste ici — [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/)
- Durable Objects existent aussi en gratuit (SQLite), plus complexes sans bénéfice ici
- **R2 a un palier gratuit (10 Go) mais exige un abonnement et un moyen de paiement** (« Complete the checkout flow ») — [R2 get started](https://developers.cloudflare.com/r2/get-started/), [changelog 25 nov. 2026](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/)

Avec 50 Mo par personne, une base Free (500 Mo) tient jusqu’à une dizaine de comptes pleins (environ 9, en gardant de la marge). Au-delà, tu pourras passer au plan Workers Paid (environ 5 $/mois, carte requise : 10 Go par base) ou répartir sur plusieurs bases. Pour toi et un ou deux proches qui n’utilisent pas tout le quota, le gratuit suffit souvent.

Le plan Workers Free n’exige pas de carte pour créer un compte et utiliser Workers + D1.

### En local (tests, maintenant)

```
cd server
cp .dev.vars.example .dev.vars
# édite INVITE_SECRET et SESSION_SECRET (des phrases longues, à toi)
npm i
npx wrangler d1 migrations apply averse-sync --local
npm test          # tests du Worker, sans rien publier
npm run dev       # http://127.0.0.1:8788  — reste sur ta machine
npm run invite    # affiche un code d'invitation
```

Dans AVERSE (carnet), mets `http://127.0.0.1:8788` comme adresse du serveur (champ avancé de Synchro) pour tester sans toucher au serveur en ligne.

### Déployer (ou redéployer) en ligne

1. Crée un compte [Cloudflare](https://dash.cloudflare.com/sign-up) (e-mail, pas de carte pour le plan Free).
2. Installe Wrangler : `npm i -g wrangler` puis `wrangler login`.
3. Dans `server/` : crée la base `wrangler d1 create averse-sync`, copie l’`database_id` dans `wrangler.toml` (déjà fait pour le serveur de Gabriel ; à refaire seulement pour un autre compte).
4. Applique le schéma : `wrangler d1 migrations apply averse-sync`. La migration `0002` ajoute seulement deux index (défis et sessions expirés). Elle n’efface aucune note ni session encore valide. Le Worker retire tout seul les lignes déjà expirées.
5. Enregistre les secrets : `wrangler secret put INVITE_SECRET` puis `wrangler secret put SESSION_SECRET`. Sans `SESSION_SECRET`, le Worker **en ligne** refuse d’ouvrir une session (erreur `config`, message explicite) au lieu d’utiliser un secret connu. En local (`localhost`, `127.0.0.1`) l’absence de secret reste tolérée, pour les tests et `wrangler dev`.
6. Quand tu es prêt : `wrangler deploy`. L’URL ressemble à `https://averse-sync.<ton-compte>.workers.dev` ; pour un autre compte, change aussi `DEFAULT_URL` dans `js/sync.js`.
7. Dans AVERSE, indique cette URL. Si tu utilises un nom de domaine personnel (pas `workers.dev`), ajoute-le aussi dans la CSP de `notes.html` (`connect-src`) et dans `ALLOWED_ORIGINS` (variable du Worker).

N’envoie jamais tes secrets dans le dépôt. Le fichier `.dev.vars` est ignoré par Git.

### Ce que fait le serveur, et ses garde-fous

- Routes : `/auth/*` (inscription par invitation, connexion, code de secours, enrôlement d’une passkey), `/pair/*` (appairage QR), `/sync/pull`, `/sync/push`, `/sync/blob` (pièces jointes, en binaire), `/me`, `/admin/invites` (protégée par `INVITE_SECRET`).
- Chaque requête de synchro est liée à la session : un compte ne peut ni lire ni écrire les éléments d’un autre (tests d’isolation).
- Le numéro de version de chaque note est décidé par le serveur ; écraser une note sans connaître sa dernière version renvoie un conflit (jamais d’écrasement silencieux).
- Défis WebAuthn à usage unique (5 minutes), sessions de 7 jours révocables (Se déconnecter), invitations à usage unique, réponses identiques pour un code inconnu (pas d’énumération), taille des requêtes bornée (2 Mo en JSON, 5,4 Mo par pièce jointe), débit limité par adresse IP.
- Budget Cloudflare gratuit : au plus **50 requêtes D1 par appel** (un `batch` compte pour une) ; un envoi groupe 20 notes au maximum et une page de pull fait 2 requêtes quelle que soit sa taille.


## Intelligence artificielle

Rien n’est activé par défaut. Deux parties indépendantes.

**Recherche par le sens (locale).** Un modèle multilingue français-anglais (`multilingual-e5-small`) se télécharge une seule fois, seulement quand tu cliques **Activer** (environ 155 Mo, à faire en Wi-Fi). Il tourne dans le navigateur, dans un Worker. Rien de tes notes ne sort. Il sert à retrouver des notes par le sens, à proposer des **Notes liées**, et à préparer « demander à mes notes ». **Désactiver et supprimer le modèle** vide ce téléchargement, sans toucher aux notes.

**Assistant, avec ta clé.** Fournisseurs prévus : Groq (proposé par défaut pour une installation neuve), Google Gemini, Mistral, OpenRouter, ou un service compatible OpenAI (adresse en https, ou localhost). Chaque clé est chiffrée sur l’appareil. Avec la synchro (v33), la clé et les réglages de l’assistant passent sur tes autres appareils, chiffrés de bout en bout avec la clé maître (voir [Synchro](#comment-ça-marche)). L’ancienne synchro Gist la faisait voyager dans son coffre. Elle n’est jamais mise dans la Sauvegarde. Elle n’est envoyée qu’au fournisseur choisi.

Fonctions : résumer une note, flashcards, expliquer ou écrire une regex, expliquer un JSON, reformuler / corriger, « demander à mes notes » (les extraits sont choisis sur l’appareil, et **seuls eux** partent). Avant chaque envoi, une fenêtre montre où part le texte et le texte exact ; aucun appel sans ton clic.

Accès : bouton **IA** de la barre d’accueil ou du carnet, **Tab** ou préfixe `?` dans la recherche, clic droit, outils JSON et regex.

La langue des réponses se règle (Auto, Français, English). L’interface reste en français. Si le service répond « saturé » (502, 503, 504), la même requête est réessayée deux fois ; un quota dépassé (429) ne l’est pas. Hors ligne, l’assistant par clé ne part pas ; la recherche locale, elle, continue de marcher.

## Hors-ligne et cache

Un service worker (`sw.js`) fait fonctionner le site sans réseau. Le cache actuel des fichiers de l’appli s’appelle `averse-v39`.

- Les pages HTML sont d’abord cherchées sur le réseau (pour voir une nouvelle version tout de suite si tu es en ligne), et prises dans le cache si tu es hors ligne.
- Le reste est d’abord pris dans le cache, puis mis à jour en arrière-plan.
- L’OCR (~11 Mo), le moteur d’IA locale, le modèle Whisper de la transcription, KaTeX, la bibliothèque PDF et le QR code **ne sont pas** téléchargés à l’installation. Ils le sont à la première utilisation, dans des caches à part (`averse-ocr-1`, `averse-ai-1`, `averse-vendor-1`, plus `transformers-cache` pour les modèles), qui survivent aux mises à jour du site. Whisper utilise les mêmes adresses que la recherche par le sens (Hugging Face et le moteur déjà autorisé) : pas de nouveau site dans `connect-src`. L’aperçu du fichier est une adresse locale `blob:`, autorisée par `media-src` sur l’accueil.

Ce nom de cache (`averse-v39`) **est** le numéro de version d’AVERSE : c’est le même que le tag Git, la Release GitHub, et la version indiquée dans un ticket **Signaler**. Il n’y a plus de chaîne figée à tenir à jour dans `js/feedback.js`.

À chaque nouvelle version, on change ce nom dans `sw.js` (`averse-v38` → `averse-v39`, etc.). Un nouveau fichier utilisé hors ligne doit aussi être ajouté à la liste `ASSETS`.

**Ce qui marche sans réseau après une 1re visite (vérifié en v33, ordinateur et téléphone).** L’accueil, la page de tous les outils, chacun des 30 outils, le carnet, la page de partage, et les bibliothèques déjà utilisées une fois : QR code, PDF, OCR (avec sa langue), KaTeX. L’IA par clé, elle, a besoin du réseau. La recherche locale par le sens marche hors ligne si le modèle est déjà téléchargé. La transcription aussi, une fois Whisper téléchargé (environ 44 Mo pour le modèle léger, 80 Mo pour le meilleur, plus le moteur d’environ 22 Mo s’il n’est pas déjà là).

Quand un nouveau service worker est prêt (à l’ouverture, au retour sur l’onglet, ou environ toutes les 30 minutes), un bandeau **Nouvelle version disponible · Recharger** s’affiche. Recharger enregistre d’abord une note en cours de frappe, puis active le nouveau service worker et recharge la page, une seule fois. GitHub Pages peut aussi garder un court instant l’ancien `sw.js`.

AVERSE ne supprime que ses propres caches (ceux dont le nom commence par `averse-`), pour ne pas toucher aux autres projets du même compte GitHub Pages.

## Stockage

**Stockage** (dans Réglages, ou la palette Ctrl+K) ouvre un panneau : l’espace utilisé sur l’appareil, la taille des notes et des pièces jointes, et celle de chaque cache (appli, bibliothèques, OCR, modèle IA). On peut vider **uniquement** les caches lourds, après confirmation — jamais les notes ni les pièces jointes. Un bouton permet de demander un stockage persistant (`navigator.storage.persist`), pour que le navigateur évite d’effacer le site s’il manque de place.

**Dans le navigateur (localStorage), entre autres :**

- `noxe-notes` : les notes
- `averse-fav`, `averse-recent` : favoris et récents
- `averse-in` : dernières valeurs des champs d’outils
- `averse-theme`, `averse-accent`, `averse-corners` (`none`, `g1` ou `g2`), `averse-rain`, `averse-split`, `averse-graph`, `averse-read` (mode lecture du carnet)
- `noxe-notes-corrompu` : copie brute du carnet si le JSON enregistré ne se lit plus (les exemples ne l’écrasent pas)
- `averse-tpl` : tes modèles de note
- `averse-att` : la liste des pièces jointes (les fichiers sont dans IndexedDB)
- `averse-cloud` : ancienne synchro Gist (jeton, identifiant) — **jamais exporté** dans la Sauvegarde
- `averse-sync-cfg` : adresse du nouveau serveur et jeton de session — **jamais exporté** dans la Sauvegarde
- `averse-ai` : réglages IA (sans la clé)
- `averse-ai-sec` : clé d’API chiffrée
- `noxe-sync` : état de la synchro par fichier

**IndexedDB :**

- `averse` : fichier lié (synchro par fichier) et clé de synchro non exportable
- `averse-att` : contenu des pièces jointes
- `averse-sync` : clé maître de la nouvelle synchro, enveloppée par une clé d’appareil non extractible
- `averse-ai` : vecteurs des notes et clé d’appareil pour l’IA

**Caches :** `averse-v39` (l’appli), `averse-share` (contenu partagé en attente, vidé dès qu’il est lu), `averse-ocr-1`, `averse-ai-1`, `averse-vendor-1`, `transformers-cache` (recherche par le sens et Whisper).

La Sauvegarde complète reprend notes, pièces jointes, favoris, récents, champs d’outils (sans secrets), thème, couleur, coins, pluie et modèles. Elle ne reprend pas le jeton GitHub, les clés d’IA, ni les réglages de la synchro.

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
css/                base, accueil, outils, carnet, IA, circuit, polices… ; doux.css = forme des styles Nuit chaude / Papier encre ; drawer.css = tiroir Contenu
server/             Worker de synchro (local : wrangler dev)
js/
  core.js           petites fonctions communes
  app.js            accueil : recherche, favoris, récents, collage, dépôt, routage
  detect.js         devine ce qui a été collé
  search.js         recherche plein texte des notes et du mémo
  panel.js          panneau de notes Ctrl+J
  drawer.js         tiroir Contenu (Ctrl+Espace) : notes et pièces jointes déjà stockées
  keys.js           raccourcis et aide « ? »
  ctxmenu.js        menu clic droit
  backup.js         sauvegarde complète
  settings.js       la fenêtre Réglages (accueil et carnet)
  theme.js, accent.js, rain.js, eggs.js, pwa.js, wco.js, feedback.js, data.js, storage.js, md-import.js, sync.js
  notes.js, notes-page.js, notes-graph.js, notes-tpl.js, notes-att.js, notes-share.js
  split.js          séparateurs du carnet
  md.js, math.js, attach.js, draw.js, photo.js, conflict.js
  vault.js, cloud.js
  ai.js, ai-bar.js, ai-notes.js, ai-worker.js, asr-worker.js, ai-mark.js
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

Ouvre `tests.html` **via le serveur** (ou en ligne sur le site). Il y a aujourd’hui **266** tests dans `tests.html`, plus 23 tests du Worker (`cd server && npm test`) et un test de bout en bout de la synchro (`server/e2e/sync.e2e.mjs`, 52 vérifications contre le Worker local : depuis la v33, aussi les réglages IA chiffrés de A vers B, et l’envoi en attente hors ligne puis repris). Vert = réussi, rouge = vrai problème, gris = « ignoré : non disponible sur ce navigateur » (une API absente, jamais pour cacher un résultat faux).

`tests.html?only=Graphe` ne lance que les tests dont le nom contient ce mot. On peut enchaîner plusieurs mots avec `|`.

Les tests rangent une copie de tes notes et réglages avant de commencer, et la remettent à la fin — aussi si tu quittes la page en cours de route. Ils utilisent une base IndexedDB et une clé de synchro à part, et un faux GitHub : aucun accès réseau réel.

Ce dépôt ne contient pas de configuration Playwright. La suite livrée avec le projet est `tests.html`.

## Publier une mise à jour

Le site est servi par GitHub Pages, depuis la branche `main`, dossier `/` (racine du dépôt), à [https://gabrealx.github.io/averse/](https://gabrealx.github.io/averse/).

**Un seul numéro de version.** Le numéro que l’on voit sur GitHub, le nom du cache du service worker, le tag et la Release sont la même chose. Exemple : la version 32, c’est le cache `averse-v32`, le tag `v32`, et une Release GitHub intitulée « AVERSE v32 ». La version affichée dans **Signaler** est lue automatiquement depuis ce nom de cache.

1. Travaille sur une branche, à partir de `main`.
2. Si tu changes des fichiers de l’appli, augmente le nom du cache dans `sw.js` (`averse-v32` → `averse-v33`, etc.). Ajoute tout nouveau fichier nécessaire hors ligne dans la liste `ASSETS`.
3. Ouvre une pull request vers `main`, titrée « AVERSE v32 » (ou le numéro suivant).
4. C’est le propriétaire du dépôt qui fusionne. Ne pas fusionner à la place.
5. Crée une Release GitHub **en brouillon** pour le même numéro, sans la publier tout de suite :

```
gh release create v32 --draft --target main --title "AVERSE v32" --notes "…"
```

Si la Release est créée **avant** la fusion, vise la branche de la version (`--target v32`) plutôt que `main`, pour que le tag ne pointe pas encore sur l’ancienne version.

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

**Signaler / suggérer** (dans Réglages, ou la recherche « signaler ») ouvre un ticket GitHub prérempli (bug, idée ou demande) sur le dépôt [GabRealX/averse](https://github.com/GabRealX/averse). Rien ne part tant que tu ne valides pas sur GitHub (il faut un compte). Les infos techniques, si tu les joins, ne contiennent pas tes notes, tes jetons ni l’adresse complète de la page. La version indiquée est celle du cache du service worker (par exemple `v31 (cache averse-v31)`).
