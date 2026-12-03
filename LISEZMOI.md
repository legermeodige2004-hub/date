# Date me — mise en ligne

1. Supabase > SQL Editor : colle `supabase-setup.sql` puis Run.
2. Supabase > Project Settings > API : copie l'URL du projet et la clé secrète (`sb_secret_...`, ou l'ancienne `service_role`)
   (régénère-la d'abord, l'ancienne a été exposée).
3. Vercel : importe le dossier `projet-date`, puis Settings > Environment Variables :
   - `SUPABASE_URL`          = l'URL du projet
   - `SUPABASE_SERVICE_KEY`  = la clé service_role
   - `ADMIN_PASSWORD`        = ton mot de passe admin
4. Redéploie (Deployments > Redeploy) pour que les variables soient prises en compte.
5. Test : `/api/verifier-admin` doit afficher « Méthode non autorisée ».
6. Admin : `/admin.html`. Page de Keke : `/`.

Les secrets ne sont plus écrits dans le code : ils vivent uniquement dans les variables Vercel.
