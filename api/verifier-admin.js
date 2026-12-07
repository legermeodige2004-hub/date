const crypto = require('crypto');

function sameSecret(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ erreur: 'Méthode non autorisée' });
  }
  // trim() comme dans les autres fonctions, sinon un espace dans Vercel bloque la connexion
  const admin = (process.env.ADMIN_PASSWORD || '').trim();
  if (!admin) {
    return res.status(500).json({ erreur: 'ADMIN_PASSWORD manquant dans les variables Vercel' });
  }
  const mdp = String((req.body && req.body.motDePasse) || '').trim();
  if (!sameSecret(mdp, admin)) {
    return res.status(401).json({ ok: false, erreur: 'Mot de passe incorrect' });
  }
  return res.status(200).json({ ok: true });
};
