# Fête du jour

Bot qui souhaite chaque matin à partir de 4h30 (heure de Paris), une bonne fête aux prénoms du jour sur Nostr.

**Compte :** [npub1m8v2eethfrywetc7mcgeszrdj0wnz5ge0207atdghesrpr9k03ps8w0hv2](https://njump.me/npub1m8v2eethfrywetc7mcgeszrdj0wnz5ge0207atdghesrpr9k03ps8w0hv2)

## Fichiers modifiables

| Fichier | Rôle |
|---|---|
| `phrases.txt` | Phrases tirées au sort, une par ligne, avec `{prenoms}` |
| `image.txt` | Image ajoutée à la note (vide = sans image) |
| `relays.txt` | Relais de publication, aussi publiés comme liste de relais du compte (NIP-65) |
| `fetes.json` | Calendrier des fêtes |

Tourne avec GitHub Actions. La clé privée est dans le secret `NOSTR_PRIVATE_KEY`.
