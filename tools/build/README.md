# tools: bedrijfspagina's, homepage-lijst, sitemap en foto's uit één bron

Bron: `data/local-businesses.json`. Dat bestand komt uit de Google Sheet "localbusinesses-kalanera" (blad KALANERA). n8n "kalanera-localbusiness-publish-json (LIVE)" zet het in de repo.

Eenmalig: `npm install --prefix tools` (sharp, puppeteer-core, smartcrop; alleen nodig voor de foto's).

```
node tools/images/photos.mjs              # nieuwe of vervangen foto's klaarmaken (zie onder)
node tools/build/build-site.mjs           # controleren en bestanden bijwerken
node tools/build/build-site.mjs --check   # alleen melden; exit 1 bij een fout of als er iets zou veranderen
```

Wat `build-site.mjs` maakt:

| Bestand | Uit | Welke bedrijven |
|---|---|---|
| `business/{slug}.html`, `business/{slug}-el.html` | `business-page.mjs` | Status **Active** en **Preview** |
| LD+JSON en verborgen lijst in `index.html` / `index-el.html` (tussen de `N8N_…`-markers) | `index-seo.mjs` | alleen **Active** |
| `sitemap.xml` | `sitemap.mjs` | vaste pagina's + **Active** |

## Status in de sheet

- **Preview**: de pagina komt op het echte adres te staan, zodat je hem kunt bekijken. Hij krijgt `noindex`, heeft geen kaart in de app en staat niet op de homepage of in de sitemap.
- **Active**: de pagina verschijnt overal. Goedkeuren is dus Status op Active zetten en publish-json draaien.
- Andere waarden (Inactive, Doen …): geen pagina. Een bestaande pagina blijft staan en wordt gemeld; verwijderen gaat met de hand.

## Controle (`validate.mjs`)

Bij elke build wordt elk bedrijf met Status Active of Preview gecontroleerd. Per Preview-bedrijf zegt de uitvoer "klaar om op Active te zetten" of hoeveel punten er nog open staan.

- **Fout** (exit 1; de pagina's worden toch gebouwd): Name leeg, Category leeg of onbekend (Camp, Drink, Eat, Other, Rent, Shop, Sleep, Travel), PhotoURL leeg / geen `/pix/`-adres / ander domein, foto staat niet in `pix/` (hoofdletters tellen mee).
- **Waarschuwing**: Location of een van de twee teksten leeg, geen Phone/Website/Email, Website geen geldig adres (bijv. alleen "Instagram"; zonder `https://` is wel goed), GoogleMapsLink geen https, foto geen .jpg/.png, foto nog niet bewerkt.
- Name_EL mag leeg: dan wordt de Engelse naam gebruikt.

## Foto's (`tools/images/photos.mjs`)

Zet de foto in `pix/` met precies de naam uit PhotoURL. Het script pakt alleen foto's van Active/Preview-bedrijven die nieuw zijn, vervangen zijn (andere inhoud dan de `sha` in `data/photo-focus.json`) of een variant missen:

1. **verkleinen**: max. 1600 px, rotatie toegepast, metadata (o.a. GPS) eruit, JPEG kwaliteit 78. Bestandsnaam blijft gelijk.
2. **varianten**: `pix/w480/<naam>.webp` en `pix/w960/<naam>.webp` voor de kaartjes.
3. **focuspunt**: de site draait in headless Chrome en app.js rekent zelf met smartcrop; het script leest per schermbreedte (mobiel, tablet, desktop) de positie af voor het kaartje en de bedrijfspagina. Preview-bedrijven worden daarvoor tijdelijk als Active geserveerd en hun pagina ter plekke gebouwd, dus er hoeft vooraf niets gebouwd te zijn.
4. **vervangen**: heeft de foto dezelfde naam maar een andere inhoud, dan komt hij in `PIX_REPLACED` in `service-worker.js`. De app haalt de oude foto dan bij de eerstvolgende update uit zijn cache.

Daarna `build-site.mjs`: die zet het focuspunt in de bedrijfspagina's. `--dry` laat alleen zien wat er zou gebeuren; `--all` meet alle focuspunten opnieuw (~2 min). Chrome: standaardpad, of zet `CHROME_PATH`.

## Een foto vervangen (standaard werkwijze)

1. Zet de nieuwe foto in `pix/` met **precies dezelfde bestandsnaam** als de oude. De Sheet blijft zoals hij is.
2. Klopt de fotograaf nog? Pas zo nodig `data/photo-credits.json` aan (naam onder de foto, EN en EL). Zonder vermelding komt er geen regel.
3. Push naar `PLAYSTORE-START`. GitHub doet de rest: verkleinen, varianten, focuspunt, pagina's en de lijst met vervangen foto's.

Een versienummer ophogen hoeft niet. `PIX_REPLACED` niet met de hand bewerken.

## Goed om te weten

- **Slug** = Name in kleine letters, alles behalve a-z en 0-9 wordt `-`. Verander je de Name, dan krijgt het bedrijf een nieuw adres; zet dan een doorverwijzing in `vercel.json`.
- **GoogleMapsLink** (kolom R): is die gevuld, dan opent de Maps-knop die link in plaats van een zoekopdracht.
- **lastmod** in de sitemap verandert alleen als een pagina inhoudelijk verandert. Een nieuwe `?v=`-versie telt niet mee.
- **Regeleinden** volgen het bestaande bestand, dus Windows (CRLF) en GitHub (LF) geven geen schijnverschillen.
- **Domein**: overal `https://kalanera.gr`. `www` stuurt door naar `kalanera.gr`.
- Het sjabloon voor de pagina's staat in `business-page.mjs`. Wil je de opmaak van de bedrijfspagina's veranderen, doe dat daar en draai het script; met de hand aangepaste pagina's worden bij de volgende build overschreven.
