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

function nettoyerCreneaux(valeur) {
  const liste = Array.isArray(valeur) ? valeur : String(valeur || '').split(',');
  return liste.map((c) => String(c).trim()).filter(Boolean).slice(0, 12);
}

module.exports = async (req, res) => {
  if (!SB_URL || !SB_KEY) {
    return res.status(500).json({ erreur: 'SUPABASE_URL ou SUPABASE_SERVICE_KEY manquant dans les variables Vercel' });
  }
  try {
    // Lecture
    if (req.method === 'GET') {
      if (req.query.all && estAdmin(req)) {
        const toutes = await sb('seances?select=*&order=created_at.desc');
        return res.status(200).json(toutes);
      }
      const actives = await sb('seances?select=id,film,lieu,date_seance,creneaux&active=eq.true&order=created_at.desc&limit=1');
      return res.status(200).json(actives[0] || null);
    }

    // Tout le reste = admin uniquement
    if (!estAdmin(req)) return res.status(401).json({ erreur: 'Non autorisé' });

    if (req.method === 'POST') {
      const { film, lieu, date_seance } = req.body || {};
      const creneaux = nettoyerCreneaux((req.body || {}).creneaux);
      if (!film || !lieu || !date_seance || creneaux.length === 0) {
        return res.status(400).json({ erreur: 'Film, lieu, date et au moins un créneau sont requis' });
      }
      const [creee] = await sb('seances', {
        method: 'POST',
        body: JSON.stringify({
          film: String(film).trim().slice(0, 120),
          lieu: String(lieu).trim().slice(0, 120),
          date_seance,
          creneaux,
          active: true,
        }),
      });
      return res.status(201).json(creee);
    }

    const id = String(req.query.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ erreur: 'Identifiant invalide' });

    if (req.method === 'PATCH') {
      const active = !!(req.body && req.body.active);
      const [maj] = await sb(`seances?id=eq.${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      });
      return res.status(200).json(maj);
    }

    if (req.method === 'DELETE') {
      await sb(`seances?id=eq.${id}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ erreur: 'Méthode non autorisée' });
  } catch (e) {
    return res.status(500).json({ erreur: e.message });
  }
};
