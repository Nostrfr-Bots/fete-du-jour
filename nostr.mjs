// Fonctions partagées par publish.mjs et sync-relays.mjs : lecture de relays.txt,
// lecture de la clé privée, publication et recherche d’événements sur les relais.
import { readFileSync } from 'node:fs';

// Relais « annuaires » où les clients Nostr vont chercher les listes de relais.
// La liste du compte y est aussi publiée pour être trouvée facilement.
export const INDEXEURS = [
  'wss://purplepag.es'
];

// Forme canonique d'une adresse de relais (minuscules, sans / final)
export function normaliserRelais(url) {
  const u = new URL(url.trim());
  let s = `${u.protocol}//${u.host.toLowerCase()}${u.pathname}${u.search}`;
  return s.replace(/\/+$/, '');
}

// Lit relays.txt : un relais par ligne, lignes vides et # ignorées
export function lireRelais() {
  const lignes = readFileSync(new URL('./relays.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'));

  const invalides = lignes.filter(r => !/^wss?:\/\/\S+$/.test(r));
  if (invalides.length) {
    throw new Error(`Relais invalides dans relays.txt : ${invalides.join(', ')}`);
  }
  const relais = [...new Set(lignes.map(normaliserRelais))];
  if (relais.length === 0) throw new Error('Aucun relais dans relays.txt.');
  return relais;
}

export async function lireCle() {
  const nip19 = await import('nostr-tools/nip19');
  const cle = (process.env.NOSTR_PRIVATE_KEY || '').trim();
  if (!cle) throw new Error('Secret NOSTR_PRIVATE_KEY manquant.');
  if (cle.startsWith('nsec')) return nip19.decode(cle).data;
  if (!/^[0-9a-f]{64}$/i.test(cle)) throw new Error('NOSTR_PRIVATE_KEY : format non reconnu (nsec ou hex attendu).');
  return Uint8Array.from(cle.match(/.{2}/g).map(b => parseInt(b, 16)));
}

const avecDelai = (p, ms) => Promise.race([
  p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), ms))
]);

// Publie un événement sur chaque relais ; renvoie le nombre de succès
export async function publier(relais, event) {
  const { Relay } = await import('nostr-tools/relay');
  const resultats = await Promise.allSettled(relais.map(async url => {
    const r = await avecDelai(Relay.connect(url), 10000);
    try {
      await avecDelai(r.publish(event), 10000);
    } finally {
      r.close();
    }
  }));
  let ok = 0;
  resultats.forEach((res, i) => {
    if (res.status === 'fulfilled') { ok++; console.log(`✅ ${relais[i]}`); }
    else console.log(`❌ ${relais[i]} : ${res.reason?.message ?? res.reason}`);
  });
  return ok;
}

// Récupère l'événement le plus récent correspondant au filtre, sur plusieurs relais
export async function chercherDernier(relais, filtre) {
  const { SimplePool } = await import('nostr-tools/pool');
  const pool = new SimplePool();
  try {
    const events = await avecDelai(pool.querySync(relais, filtre, { maxWait: 8000 }), 15000);
    events.sort((a, b) => b.created_at - a.created_at);
    return events[0] ?? null;
  } catch (e) {
    console.log(`⚠️ Lecture de la liste actuelle impossible : ${e.message}`);
    return null;
  } finally {
    pool.close(relais);
  }
}
