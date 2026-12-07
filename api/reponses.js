const crypto = require('crypto');

const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_KEY;
const ADMIN = (process.env.ADMIN_PASSWORD || '').trim();

function estAdmin(req) {
  if (!ADMIN) return false;
  const p = String(req.headers['x-admin-password'] || '').trim();
  const a = crypto.createHash('sha256').update(p).digest();
  const b = crypto.createHash('sha256').update(ADMIN).digest();
  return crypto.timingSafeEqual(a, b);
}

async function sb(path, options = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SB_KEY,
      // Anciennes clés (JWT, "eyJ...") : aussi dans Authorization.
      // Nouvelles clés secrètes ("sb_secret_...") : uniquement dans apikey.
      ...(SB_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SB_KEY}` } : {}),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(options.headers || {}),
    },
  });
  const texte = await r.text();
  const data = texte ? JSON.parse(texte) : null;
  if (!r.ok) throw new Error((data && data.message) || 'Erreur Supabase');
  return data;
}

module.exports = async (req, res) => {
  if (!SB_URL || !SB_KEY) {
    return res.status(500).json({ erreur: 'SUPABASE_URL ou SUPABASE_SERVICE_KEY manquant dans les variables Vercel' });
  }
  try {
    // ---------- Admin : voir les réponses ----------
    if (req.method === 'GET') {
      if (!estAdmin(req)) return res.status(401).json({ erreur: 'Non autorisé' });
      const liste = await sb('reponses?select=*&order=created_at.desc');
      return res.status(200).json(liste);
    }

    // ---------- Admin : supprimer une réponse, ou toutes ----------
    if (req.method === 'DELETE') {
      if (!estAdmin(req)) return res.status(401).json({ erreur: 'Non autorisé' });
      if (req.query.all) {
        await sb('reponses?id=not.is.null', { method: 'DELETE' });
        return res.status(200).json({ ok: true });
      }
      const id = String(req.query.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ erreur: 'Identifiant invalide' });
      await sb(`reponses?id=eq.${id}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    // ---------- Invité : enregistrer une réponse ----------
    if (req.method === 'POST') {
      const b = req.body || {};
      const token = String(b.token || '');
      const prenom = String(b.prenom || '').trim().slice(0, 60);
      const mot = String(b.mot || '').trim().slice(0, 500);
      const creneau = String(b.creneau || '').trim();
      const seanceId = String(b.seance_id || '');

      if (!/^[0-9a-f]{32}$/.test(token)) {
        return res.status(403).json({ erreur: 'Invitation invalide. Scanne ton QR code.' });
      }
      if (!prenom || !creneau) return res.status(400).json({ erreur: 'Prénom et créneau requis' });
      if (!/^[0-9a-f-]{36}$/i.test(seanceId)) return res.status(400).json({ erreur: 'Activité invalide' });

      // On vérifie tout AVANT de consommer l'invitation
      const trouvees = await sb(`seances?select=id,film,creneaux&id=eq.${seanceId}&active=eq.true`);
      const seance = trouvees[0];
      if (!seance) return res.status(404).json({ erreur: 'Cette activité n’est plus disponible' });
      if (!seance.creneaux.includes(creneau)) return res.status(400).json({ erreur: 'Créneau invalide' });

      // Consommation atomique de l'invitation : un seul envoi possible par QR code
      const prises = await sb(`invitations?token=eq.${token}&actif=eq.true&utilise=eq.false`, {
        method: 'PATCH',
        body: JSON.stringify({ utilise: true, used_at: new Date().toISOString() }),
      });
      const inv = prises[0];
      if (!inv) {
        return res.status(403).json({ erreur: 'Cette invitation n’est plus valable ou a déjà été utilisée.' });
      }

      try {
        const [enregistree] = await sb('reponses', {
          method: 'POST',
          body: JSON.stringify({
            seance_id: seance.id,
            invitation_id: inv.id,
            invitation_nom: inv.nom,
            prenom,
            film: seance.film,
            creneau,
            mot: mot || null,
          }),
        });
        return res.status(201).json({ ok: true, id: enregistree.id });
      } catch (e) {
        // L'enregistrement a échoué : on rend l'invitation utilisable
        await sb(`invitations?id=eq.${inv.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ utilise: false, used_at: null }),
        }).catch(() => {});
        throw e;
      }
    }

    return res.status(405).json({ erreur: 'Méthode non autorisée' });
  } catch (e) {
    console.error(e); // détail visible dans les logs Vercel
    return res.status(500).json({ erreur: 'Erreur technique. Veuillez réessayer.' });
  }
};
