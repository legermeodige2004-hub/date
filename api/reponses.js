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
      // Les anciennes clés (JWT, "eyJ...") vont aussi dans Authorization ;
      // les nouvelles clés secrètes ("sb_secret_...") vont uniquement dans apikey.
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
    // Admin : voir les réponses
    if (req.method === 'GET') {
      if (!estAdmin(req)) return res.status(401).json({ erreur: 'Non autorisé' });
      const liste = await sb('reponses?select=*&order=created_at.desc');
      return res.status(200).json(liste);
    }

    // Public : enregistrer une réponse
    if (req.method === 'POST') {
      const b = req.body || {};
      const prenom = String(b.prenom || '').trim().slice(0, 60);
      const mot = String(b.mot || '').trim().slice(0, 500);
      const creneau = String(b.creneau || '').trim();
      const seanceId = String(b.seance_id || '');

      if (!prenom || !creneau) {
        return res.status(400).json({ erreur: 'Prénom et créneau requis' });
      }
      if (!/^[0-9a-f-]{36}$/i.test(seanceId)) {
        return res.status(400).json({ erreur: 'Séance invalide' });
      }

      const trouvees = await sb(`seances?select=id,film,lieu,date_seance,creneaux&id=eq.${seanceId}&active=eq.true`);
      const seance = trouvees[0];
      if (!seance) return res.status(404).json({ erreur: 'Cette séance n’est plus disponible' });
      if (!seance.creneaux.includes(creneau)) {
        return res.status(400).json({ erreur: 'Créneau invalide' });
      }

      const [enregistree] = await sb('reponses', {
        method: 'POST',
        body: JSON.stringify({
          seance_id: seance.id,
          prenom,
          film: seance.film,
          creneau,
          mot: mot || null,
        }),
      });
      return res.status(201).json({ ok: true, id: enregistree.id });
    }

    return res.status(405).json({ erreur: 'Méthode non autorisée' });
  } catch (e) {
    return res.status(500).json({ erreur: e.message });
  }
};
