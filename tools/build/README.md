# tools/build: bedrijfspagina's, homepage-lijst en sitemap uit één bron

Bron: `data/local-businesses.json`. Dat bestand komt uit de Google Sheet "localbusinesses-kalanera" (blad KALANERA). n8n "kalanera-localbusiness-publish-json (LIVE)" zet het in de repo.

```
node tools/build/build-site.mjs           # bestanden bijwerken
node tools/build/build-site.mjs --check   # alleen melden wat er zou veranderen (exit 1 bij verschil)
```

Wat het script maakt:

| Bestand | Uit | Welke bedrijven |
|---|---|---|
| `business/{slug}.html`, `business/{slug}-el.html` | `business-page.mjs` | Status **Active** en **Preview** |
| LD+JSON en verborgen lijst in `index.html` / `index-el.html` (tussen de `N8N_…`-markers) | `index-seo.mjs` | alleen **Active** |
| `sitemap.xml` | `sitemap.mjs` | vaste pagina's + **Active** |

## Status in de sheet

- **Preview**: de pagina komt op het echte adres te staan, zodat je hem kunt bekijken. Hij krijgt `noindex`, heeft geen kaart in de app en staat niet op de homepage of in de sitemap.
- **Active**: de pagina verschijnt overal. Goedkeuren is dus Status op Active zetten en publish-json draaien.
- Andere waarden (Inactive, Doen …): geen pagina. Een bestaande pagina blijft staan en wordt gemeld; verwijderen gaat met de hand.

## Goed om te weten

- **Slug** = Name in kleine letters, alles behalve a-z en 0-9 wordt `-`. Verander je de Name, dan krijgt het bedrijf een nieuw adres; zet dan een doorverwijzing in `vercel.json`.
- **Fotopositie** komt uit `data/photo-focus.json`, gemaakt door `CursorKNBD-intern/tools/images/compute-focus.mjs`.
- **GoogleMapsLink** (kolom R): is die gevuld, dan opent de Maps-knop die link in plaats van een zoekopdracht.
- **lastmod** in de sitemap verandert alleen als een pagina inhoudelijk verandert. Een nieuwe `?v=`-versie telt niet mee.
- **Regeleinden** volgen het bestaande bestand, dus Windows (CRLF) en GitHub (LF) geven geen schijnverschillen.
- **Domein**: overal `https://kalanera.gr`. `www` stuurt door naar `kalanera.gr`.
- Het sjabloon voor de pagina's staat in `business-page.mjs`. Wil je de opmaak van de bedrijfspagina's veranderen, doe dat daar en draai het script; met de hand aangepaste pagina's worden bij de volgende build overschreven.
