// Fête du jour → Nostr (version GitHub Actions)
// Reprend la logique du flux n8n « Fête du jour → Nostr ».
import { readFileSync } from 'node:fs';
import { lireRelais, lireCle, publier } from './nostr.mjs';

const RELAYS = lireRelais();
// Lit un fichier texte : lignes non vides, hors commentaires (#)
const lireLignes = nom => readFileSync(new URL(`./${nom}`, import.meta.url), 'utf8')
  .split(/\r?\n/)
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'));

// Image : fichier image.txt (une adresse, ou rien pour publier sans image)
const images = lireLignes('image.txt');
if (images.length > 1) throw new Error('image.txt doit contenir une seule adresse d’image.');
if (images.length === 1 && !/^https?:\/\/\S+$/.test(images[0])) {
  throw new Error(`Adresse d’image invalide dans image.txt : ${images[0]}`);
}
const IMAGE_URL = images[0] ?? null;

// Phrases : fichier phrases.txt (une par ligne, avec {prenoms})
const PHRASES = lireLignes('phrases.txt');
if (PHRASES.length === 0) throw new Error('Aucune phrase dans phrases.txt.');
const sansPrenoms = PHRASES.filter(p => !p.includes('{prenoms}'));
if (sansPrenoms.length) {
  throw new Error(`Phrases sans {prenoms} dans phrases.txt :\n${sansPrenoms.join('\n')}`);
}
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
if (!jour || !mois || !annee) throw new Error("Impossible de déterminer la date du jour en Europe/Paris.");
const cleDate = `${mois}-${jour}`;
const date = `${jour}/${mois}/${annee}`;

const fete = base[cleDate];
if (!base || typeof base !== 'object' || Array.isArray(base)) {
  throw new Error('La base des fêtes (fetes.json) est absente ou mal formée.');
}
if (!fete || typeof fete !== 'object' || Array.isArray(fete)) {
  throw new Error(`Aucune entrée trouvée dans la base pour ${cleDate}.`);
}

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

const messages = PHRASES.map(p => p.replaceAll('{prenoms}', L));

const content = [
  `📆 ${date}`,
  '',
  messages[Math.floor(Math.random() * messages.length)].trim(),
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
