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
  if (!estAdmin(req)) return res.status(401).json({ erreur: 'Non autorisé' });
  try {
    if (req.method === 'GET') {
      const liste = await sb('invitations?select=*&order=created_at.desc');
      return res.status(200).json(liste);
    }

    if (req.method === 'POST') {
      const b = req.body || {};
      const nom = String(b.nom || '').trim().slice(0, 60) || 'Invité';
      const quantite = Math.min(50, Math.max(1, parseInt(b.quantite, 10) || 1));
      const lignes = Array.from({ length: quantite }, (_, i) => ({
        nom: quantite > 1 ? `${nom} ${i + 1}` : nom,
        token: crypto.randomBytes(16).toString('hex'),
      }));
      const creees = await sb('invitations', { method: 'POST', body: JSON.stringify(lignes) });
      return res.status(201).json(creees);
    }

    const id = String(req.query.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ erreur: 'Identifiant invalide' });

    if (req.method === 'PATCH') {
      const b = req.body || {};
      const maj = {};
      if (typeof b.actif === 'boolean') maj.actif = b.actif;
      if (b.utilise === false) Object.assign(maj, { utilise: false, used_at: null });
      if (!Object.keys(maj).length) return res.status(400).json({ erreur: 'Rien à modifier' });
      const [inv] = await sb(`invitations?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(maj) });
      return res.status(200).json(inv);
    }

    if (req.method === 'DELETE') {
      await sb(`invitations?id=eq.${id}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ erreur: 'Méthode non autorisée' });
  } catch (e) {
    console.error(e); // détail visible dans les logs Vercel
    return res.status(500).json({ erreur: 'Erreur technique. Veuillez réessayer.' });
  }
};
