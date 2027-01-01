# Fête du jour

Bot Nostr qui souhaite chaque matin une bonne fête aux prénoms du jour.

**Compte :** [npub1m8v2eethfrywetc7mcgeszrdj0wnz5ge0207atdghesrpr9k03ps8w0hv2](https://njump.me/npub1m8v2eethfrywetc7mcgeszrdj0wnz5ge0207atdghesrpr9k03ps8w0hv2)

## Fonctionnement

- Publication chaque jour à partir de 4h30, heure de Paris, via GitHub Actions.
- Une phrase est tirée au sort, complétée par les prénoms du jour, les autres saints, une image et des hashtags.
- La liste de relais du compte (NIP-65) est alignée sur `relays.txt` à chaque lancement et à chaque modification du fichier.

## Personnaliser

| Fichier | Contenu |
|---|---|
| `phrases.txt` | Phrases de la note, une par ligne, avec `{prenoms}` |
| `image.txt` | Adresse de l'image (vide = pas d'image) |
| `relays.txt` | Relais de publication, un par ligne |
| `fetes.json` | Calendrier des fêtes |

Dans ces fichiers `.txt`, une ligne qui commence par `#` est ignorée.

## Tester

**Actions → Fête du jour → Run workflow**, case « Aperçu » cochée : la note du jour s'affiche dans le journal sans être publiée.

## Configuration

Secret GitHub requis : `NOSTR_PRIVATE_KEY` (clé nsec ou hex du compte).
