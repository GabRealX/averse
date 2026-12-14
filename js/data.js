/* data.js — LE fichier à modifier pour changer le contenu du site (liens du pied de page). */

const SITE={

  /* Liens du pied de page. Liste vide = rien n'est affiché.
     Ajoute les tiens ici, par exemple {label:'github', url:'https://github.com/ton-pseudo'}. */
  links:[],

  /* v6 — « Signaler / Suggérer » (js/feedback.js) :
     feedbackRepo  : le dépôt GitHub où s'ouvre le ticket (formulaire prérempli, rien n'est envoyé sans toi)
     feedbackEmail : adresse de secours (bouton « Par e-mail ») ; vide = bouton caché */
  feedbackRepo:'GabRealX/averse',
  feedbackEmail:''
};
window.SITE=SITE;
