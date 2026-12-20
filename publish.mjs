// Publie sur Nostr la note du jour : les prénoms fêtés à la date du jour (heure de Paris),
// une phrase tirée au sort dans phrases.txt, l'image de image.txt et les hashtags.
import { readFileSync } from 'node:fs';
import { lireRelais, lireCle, publier } from './nostr.mjs';

// ---------- Configuration ----------

const RELAYS = lireRelais();
const HASHTAGS = '#FeteDuJour #BonneFete #NostrFr';
const TAGS = [['t', 'FeteDuJour'], ['t', 'BonneFete'], ['t', 'NostrFr']]; // mêmes hashtags, en tags Nostr
const HEURE_PARIS = '04:30'; // heure de publication prévue, heure de Paris (doit correspondre aux crons)
const DRY_RUN = process.env.DRY_RUN === 'true'; // aperçu : affiche la note sans la publier

// Lignes utiles d'un fichier texte du dépôt (hors lignes vides et commentaires #)
const lireLignes = nom => readFileSync(new URL(`./${nom}`, import.meta.url), 'utf8')
  .split(/\r?\n/)
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'));

// image.txt : une adresse d'image, ou aucune pour publier sans image
const images = lireLignes('image.txt');
if (images.length > 1) throw new Error('image.txt doit contenir une seule adresse d’image.');
if (images.length === 1 && !/^https?:\/\/\S+$/.test(images[0])) {
  throw new Error(`Adresse d’image invalide dans image.txt : ${images[0]}`);
}
const IMAGE_URL = images[0] ?? null;

// phrases.txt : une phrase par ligne, chacune contenant {prenoms}
const PHRASES = lireLignes('phrases.txt');
if (PHRASES.length === 0) throw new Error('Aucune phrase dans phrases.txt.');
const sansPrenoms = PHRASES.filter(p => !p.includes('{prenoms}'));
if (sansPrenoms.length) {
  throw new Error(`Phrases sans {prenoms} dans phrases.txt :\n${sansPrenoms.join('\n')}`);
}

// ---------- 1. Vérifier que c'est l'heure de publier ----------
// Les tâches planifiées GitHub sont en UTC. Le workflow est déclenché aux deux heures UTC
// qui peuvent correspondre à HEURE_PARIS (heure d'hiver et heure d'été) ; seul le
// déclenchement qui tombe à HEURE_PARIS ce jour-là publie.
// Le calcul part de l'heure prévue par le cron et non de l'heure réelle de démarrage,
// car GitHub lance souvent les tâches planifiées avec du retard.

// Heure de Paris au format "HH:MM"
function heureParis(dateUtc) {
  const p = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris'
  }).formatToParts(dateUtc);
  const get = t => p.find(x => x.type === t).value;
  return `${get('hour')}:${get('minute')}`;
}

const schedule = process.env.SCHEDULE; // ex. "30 3 * * *" ; vide pour un lancement manuel
if (schedule) {
  const [minute, heureUtc] = schedule.trim().split(/\s+/).map(Number);
  const prevu = new Date();
  prevu.setUTCHours(heureUtc, minute, 0, 0);
  // Démarrage retardé au-delà de minuit UTC : l'heure prévue était la veille
  if (prevu > new Date()) prevu.setUTCDate(prevu.getUTCDate() - 1);
  const h = heureParis(prevu);
  if (h !== HEURE_PARIS) {
    console.log(`Cron "${schedule}" = ${h} à Paris aujourd'hui : rien à publier.`);
    process.exit(0);
  }
}

// ---------- 2. Rédiger la note ----------

// Date du jour à Paris : clé "MM-JJ" pour fetes.json, et "JJ/MM/AAAA" pour la note
const parts = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Paris'
}).formatToParts(new Date());
const get = t => parts.find(p => p.type === t)?.value;
const [jour, mois, annee] = [get('day'), get('month'), get('year')];
if (!jour || !mois || !annee) throw new Error('Impossible de déterminer la date du jour en Europe/Paris.');
const cleDate = `${mois}-${jour}`;
const date = `${jour}/${mois}/${annee}`;

// fetes.json : pour chaque jour, prénoms principaux, variantes et autres saints
const base = JSON.parse(readFileSync(new URL('./fetes.json', import.meta.url), 'utf8'));
if (!base || typeof base !== 'object' || Array.isArray(base)) {
  throw new Error('La base des fêtes (fetes.json) est absente ou mal formée.');
}
const fete = base[cleDate];
if (!fete || typeof fete !== 'object' || Array.isArray(fete)) {
  throw new Error(`Aucune entrée trouvée dans la base pour ${cleDate}.`);
}

const nettoyer = v => Array.isArray(v) ? v.map(p => String(p).trim()).filter(Boolean) : [];

// Comparaison des prénoms sans tenir compte des accents ni de la casse
const normaliser = p => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Retire les doublons, ainsi que les prénoms déjà présents dans « existantes »
const dedupliquer = (valeurs, existantes = new Set()) => {
  const seen = new Set(existantes);
  return valeurs.filter(p => {
    const k = normaliser(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

// Prénoms mis en avant : principaux + variantes ; autres saints : ceux qui ne sont pas déjà cités
const prenoms = dedupliquer([...nettoyer(fete.principaux), ...nettoyer(fete.variantes)]);
if (prenoms.length === 0) throw new Error(`Aucun prénom principal pour ${cleDate}.`);
const autres = dedupliquer(nettoyer(fete.autres_saints), new Set(prenoms.map(normaliser)));

// « A », « A et B », « A, B et C »
const liste = v => v.length === 1 ? v[0]
  : v.slice(0, -1).join(', ') + ' et ' + v[v.length - 1];

const phrases = PHRASES.map(p => p.replaceAll('{prenoms}', liste(prenoms)));
const phrase = phrases[Math.floor(Math.random() * phrases.length)].trim(); // tirage au sort

const content = [
  `📆 ${date}`,
  '',
  phrase,
  autres.length ? '' : null, // ligne vide entre la phrase et les autres saints
  autres.length ? `Nous fêtons également les ${liste(autres)}.` : null,
  IMAGE_URL,
  HASHTAGS
].filter(l => l !== null).join('\n');

console.log('--- Note ---\n' + content + '\n------------');
console.log('Relais : ' + RELAYS.join(', '));
if (DRY_RUN) process.exit(0);

// ---------- 3. Signer et publier ----------

const { finalizeEvent } = await import('nostr-tools/pure');
const sk = await lireCle();

const event = finalizeEvent({
  kind: 1, // note texte
  created_at: Math.floor(Date.now() / 1000),
  tags: TAGS,
  content
}, sk);

// Échec du job seulement si aucun relais n'a accepté la note
const ok = await publier(RELAYS, event);
console.log(`Événement ${event.id} publié sur ${ok}/${RELAYS.length} relais.`);
process.exit(ok === 0 ? 1 : 0);
