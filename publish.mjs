// Fête du jour → Nostr (version GitHub Actions)
// Reprend la logique du flux n8n « Fête du jour → Nostr ».
import { readFileSync } from 'node:fs';
import { lireRelais, lireCle, publier } from './nostr.mjs';

const RELAYS = lireRelais();
const IMAGE_URL =
  'https://blossom.primal.net/73dea30e0642a5b99eb33a390102633d5139a8ffe69504b27deef2bc4a4e8f92.png';
const HASHTAGS = '#FeteDuJour #BonneFete #NostrFr';
const TAGS = [['t', 'FeteDuJour'], ['t', 'BonneFete'], ['t', 'NostrFr']];
const HEURES_PARIS = [5];
const DRY_RUN = process.env.DRY_RUN === 'true';

// ---------- 1. Faut-il publier maintenant ? ----------
// GitHub ne connaît que l'heure UTC : le workflow se déclenche à deux heures UTC
// possibles (hiver / été) et on ne garde que celle qui tombe à 05:00 à Paris.
// On se base sur l'heure prévue du cron (pas l'heure réelle), car GitHub
// démarre souvent les tâches planifiées avec du retard.
function heureParis(dateUtc) {
  const p = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris'
  }).formatToParts(dateUtc);
  return Number(p.find(x => x.type === 'hour').value);
}

const schedule = process.env.SCHEDULE; // ex. "0 4 * * *", vide si lancement manuel
if (schedule) {
  const [minute, heureUtc] = schedule.trim().split(/\s+/).map(Number);
  const prevu = new Date();
  prevu.setUTCHours(heureUtc, minute, 0, 0);
  // Si le cron a démarré après minuit UTC avec retard, on reste sur le bon jour
  if (prevu > new Date()) prevu.setUTCDate(prevu.getUTCDate() - 1);
  const h = heureParis(prevu);
  if (!HEURES_PARIS.includes(h)) {
    console.log(`Cron "${schedule}" = ${h}h à Paris aujourd'hui : rien à publier.`);
    process.exit(0);
  }
}

// ---------- 2. Préparer la note (identique au nœud n8n) ----------
const base = JSON.parse(readFileSync(new URL('./fetes.json', import.meta.url), 'utf8'));

const parts = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Paris'
}).formatToParts(new Date());
const get = t => parts.find(p => p.type === t)?.value;
const [jour, mois, annee] = [get('day'), get('month'), get('year')];
const cleDate = `${mois}-${jour}`;
const date = `${jour}/${mois}/${annee}`;

const fete = base[cleDate];
if (!fete) throw new Error(`Aucune entrée trouvée dans la base pour ${cleDate}.`);

const nettoyer = v => Array.isArray(v) ? v.map(p => String(p).trim()).filter(Boolean) : [];
const normaliser = p => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dedupliquer = (valeurs, existantes = new Set()) => {
  const seen = new Set(existantes);
  return valeurs.filter(p => {
    const k = normaliser(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const prenoms = dedupliquer([...nettoyer(fete.principaux), ...nettoyer(fete.variantes)]);
if (prenoms.length === 0) throw new Error(`Aucun prénom principal pour ${cleDate}.`);
const autres = dedupliquer(nettoyer(fete.autres_saints), new Set(prenoms.map(normaliser)));

const liste = v => v.length === 1 ? v[0]
  : v.slice(0, -1).join(', ') + ' et ' + v[v.length - 1];
const L = liste(prenoms);

const messages = [
  `🎉 Aujourd'hui, nous souhaitons une bonne fête aux ${L} !`,
  `🌸 Aujourd'hui, les ${L} sont à l'honneur. Excellente fête !`,
  `🥳 Aujourd'hui, c'est la fête des ${L} ! Passez une merveilleuse journée.`,
  `✨ Une belle pensée pour les ${L} aujourd'hui. Bonne fête !`,
  `💐 Aujourd'hui, nous souhaitons une excellente fête aux ${L}.`,
  `🌞 Aujourd'hui, nous célébrons les ${L}. Très belle fête !`,
  `🎊 Toutes nos pensées aux ${L} en ce jour particulier !`,
  `🕊️ Aujourd'hui, une pensée chaleureuse pour les ${L}. Bonne fête !`,
  `🌟 Aujourd'hui est le jour des ${L}. Profitez pleinement de cette belle journée !`,
  `🥂 Aujourd'hui est un jour spécial pour les ${L}. Excellente fête !`
];

const content = [
  `📆 ${date}`,
  '',
  messages[Math.floor(Math.random() * messages.length)],
  autres.length ? `Nous fêtons également les ${liste(autres)}.` : null,
  IMAGE_URL,
  HASHTAGS
].filter(l => l !== null).join('\n');

console.log('--- Note ---\n' + content + '\n------------');
console.log('Relais : ' + RELAYS.join(', '));
if (DRY_RUN) process.exit(0);

// ---------- 3. Signer et publier sur Nostr ----------
const { finalizeEvent } = await import('nostr-tools/pure');
const sk = await lireCle();

const event = finalizeEvent({
  kind: 1,
  created_at: Math.floor(Date.now() / 1000),
  tags: TAGS,
  content
}, sk);

const ok = await publier(RELAYS, event);
console.log(`Événement ${event.id} publié sur ${ok}/${RELAYS.length} relais.`);
process.exit(ok === 0 ? 1 : 0);
