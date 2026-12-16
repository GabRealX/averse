# Serveur de synchro AVERSE

Petit Cloudflare Worker, pour toi et quelques proches. Les notes arrivent **déjà chiffrées** : le serveur ne peut pas les lire. Chaque compte a 50 Mo (réglable avec `QUOTA_BYTES` dans `wrangler.toml`).

Déployé sur `https://averse-sync.gabmulr17.workers.dev` (compte Cloudflare gratuit). Les secrets ne sont jamais dans le dépôt. Pour tester en local, sans toucher au serveur en ligne :

```
cp .dev.vars.example .dev.vars   # puis choisis INVITE_SECRET et SESSION_SECRET
npm i
npx wrangler d1 migrations apply averse-sync --local
npm test
npm run dev                      # http://127.0.0.1:8788
npm run invite                   # un code à usage unique
```

Test de bout en bout (navigateur réel + passkeys virtuelles, contre ce Worker local) : sers la racine du dépôt (par ex. `npx http-server .. -p 8781`), puis `APP=http://localhost:8781/ node e2e/sync.e2e.mjs`. Il crée des comptes, ajoute un appareil par QR, vérifie les pièces jointes, le PRF, le code de secours, un conflit et la migration d’un faux Gist (GitHub simulé, aucune requête réelle).

Dans le carnet AVERSE, ouvre **Synchro** et indique `http://127.0.0.1:8788`.

## Déploiement (déjà fait ; à refaire pour un autre compte)

1. Compte Cloudflare (plan Free : pas de carte pour Workers + D1).
2. `wrangler login`
3. `wrangler d1 create averse-sync` — copie l’identifiant dans `wrangler.toml`.
4. `wrangler d1 migrations apply averse-sync`
5. `wrangler secret put INVITE_SECRET` et `wrangler secret put SESSION_SECRET` (obligatoire en ligne : sans ce secret, le Worker refuse les sessions)
6. `wrangler deploy`.

Détails, limites et invitations : voir `DOCUMENTATION.md`, sections « Synchro et sécurité » et « Déployer le serveur de synchro ».

R2 n’est pas utilisé (il demanderait une carte). Le stockage est D1.
