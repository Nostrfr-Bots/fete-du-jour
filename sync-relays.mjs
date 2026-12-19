// Synchronise la liste de relais du compte (NIP-65, kind 10002) avec relays.txt.
// Tous les relais sont déclarés en lecture + écriture (tag "r" sans marqueur).
// Ne publie que si la liste actuelle du compte est différente du fichier.
import { lireRelais, lireCle, publier, chercherDernier, normaliserRelais, INDEXEURS } from './nostr.mjs';

const DRY_RUN = process.env.DRY_RUN === 'true';

const voulus = lireRelais();

// En mode aperçu sans clé : on affiche seulement la liste du fichier
if (DRY_RUN && !(process.env.NOSTR_PRIVATE_KEY || '').trim()) {
  console.log(`Mode aperçu sans clé : liste prévue (${voulus.length} relais) : ${voulus.join(', ')}`);
  console.log('Ajoute le secret NOSTR_PRIVATE_KEY pour comparer avec la liste actuelle du compte.');
  process.exit(0);
}

const sk = await lireCle();
const { finalizeEvent, getPublicKey } = await import('nostr-tools/pure');
const pubkey = getPublicKey(sk);

// 1. Liste actuellement publiée par le compte
const actuel = await chercherDernier(
  [...new Set([...voulus, ...INDEXEURS])],
  { kinds: [10002], authors: [pubkey] }
);

// Relais actuels sous la forme "url" (lecture+écriture) ou "url|read" / "url|write"
const actuels = (actuel?.tags ?? [])
  .filter(t => t[0] === 'r' && t[1])
  .map(t => {
    try { return normaliserRelais(t[1]) + (t[2] ? `|${t[2]}` : ''); }
    catch { return t[1]; }
  });

const identique =
  actuel &&
  actuels.length === voulus.length &&
  voulus.every(r => actuels.includes(r));

if (identique) {
  console.log(`Liste de relais déjà à jour (${voulus.length} relais).`);
  process.exit(0);
}

console.log(actuel
  ? `Liste actuelle : ${actuels.join(', ') || '(vide)'}`
  : 'Aucune liste de relais trouvée pour ce compte.');
console.log(`Nouvelle liste : ${voulus.join(', ')}`);

if (DRY_RUN) {
  console.log('Mode aperçu : rien n’est publié.');
  process.exit(0);
}

// 2. Publication de la nouvelle liste
const event = finalizeEvent({
  kind: 10002,
  created_at: Math.floor(Date.now() / 1000),
  tags: voulus.map(r => ['r', r]),
  content: ''
}, sk);

// On publie sur les nouveaux relais, les annuaires, et aussi les anciens relais
// pour que leur copie de l'ancienne liste soit remplacée.
const anciens = actuels.map(r => r.split('|')[0]);
const cibles = [...new Set([...voulus, ...INDEXEURS, ...anciens])];

const ok = await publier(cibles, event);
console.log(`Liste de relais publiée sur ${ok}/${cibles.length} relais.`);
process.exit(ok === 0 ? 1 : 0);
