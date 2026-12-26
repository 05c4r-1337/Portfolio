# Portfölj

Oscar Johanssons portfölj. ASP.NET Core-backend och en Vite/TypeScript-klient med three.js och Pretext.

- Hero: en 5"-freestyledrönare i three.js, byggd av primitiver. Introt flödar runt den rad för rad med
  Pretext (`layoutNextLineRange`). Dra i drönaren så flyttar sig texten varje frame, utan att DOM:en mäts.
  Klicka för roll, flip, power loop och yaw spin. Drönarens viloläge väljs genom att testa ett rutnät av positioner och behålla den där namnet får vara ifred.
  Namnet behåller sina rader och knuffas bara i sidled.
  När man scrollar följer drönaren med i högermarginalen. Är marginalen smalare än `ROOMY` i `main.ts` blir den liten
  och sticker in från högerkanten, bakom innehållet. Med reducerad rörelse stannar den i heron.
- Bakgrund: en flygtur genom en bando. Scrollen driver kameran framåt.
- OSD i Betaflight-stil: batteriet (6S) laddas ur med scrollen, timern är tiden på sidan och spakarna visar vad
  drönaren gör.
- Språk: svenska och engelska, byts i menyn utan omladdning. Sidan öppnas alltid på svenska, utom med
  `?lang=en` i adressen.
- Projekt: masonry-rutnät där varje korts höjd räknas fram med Pretext (`prepare`/`layout`,
  `measureNaturalWidth` för taggarna) innan kortet placeras. Filtrering och resize är ren aritmetik.
- Backend: minimal API i .NET 10 som serverar innehållet från `Content/portfolio*.json` (laddas om när filen
  ändras) och sparar kontaktformuläret i SQLite med EF Core (validering, honeypot, rate limit).

## Struktur

```
src/Portfolio.Api/          ASP.NET Core (net10.0)
  Content/portfolio.json    innehållet på svenska, redigera här
  Content/portfolio.en.json samma innehåll på engelska, håll dem i synk
  Program.cs                endpoints
  wwwroot/                  byggd klient (genereras, ignoreras av git)
  App_Data/portfolio.db     kontaktmeddelanden (skapas vid start)
client/                     Vite + TypeScript
  src/scene.ts              three.js-renderare, kamera och ljus
  src/quad.ts               drönarmodellen
  src/bando.ts              bakgrunden
  src/tricks.ts             tricken som funktioner av tiden
  src/osd.ts                OSD:n längst ner
  src/flow.ts               Pretext-textflöde runt en cirkel
  src/masonry.ts            Pretext-mätt projektgrid
  src/i18n.ts               gränssnittets texter på svenska och engelska
  src/main.ts               ihopkoppling, drag, kontaktformulär
tests/Portfolio.Tests/      xUnit + WebApplicationFactory
```

## Köra

.NET-SDK:n finns i `~/.dotnet` (systemets `/usr/bin/dotnet` har bara runtimes):

```sh
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH
```

Utveckling, två terminaler:

```sh
cd src/Portfolio.Api && dotnet run          # API på http://localhost:5080
cd client && npm install && npm run dev     # http://localhost:5173, /api proxas till 5080
```

Produktion (en process):

```sh
cd client && npm run build                  # bygger till src/Portfolio.Api/wwwroot
cd ../src/Portfolio.Api && dotnet publish -c Release -o ../../publish
ASPNETCORE_URLS=http://0.0.0.0:5080 dotnet ../../publish/Portfolio.Api.dll
```

Tester: `dotnet test` i roten. Typkontroll av klienten: `npm run typecheck` i `client/`.

Driftsättning på servern (Caddy + systemd, se `deploy/`):

```sh
deploy/deploy.sh             # bygg och lägg ut sidan
deploy/set-telegram.sh       # spara bot-token på servern, så skickas kontaktmeddelanden till Telegram
```

## API

| Metod | Väg | |
|---|---|---|
| GET | `/api/portfolio?lang=en` | allt innehåll; `lang` fungerar på alla vägar för innehåll och kontakt, standard är `sv` |
| GET | `/api/projects?tag=C%23` | projekt, valfritt filtrerade på tagg |
| GET | `/api/projects/{id}` | ett projekt |
| POST | `/api/contact` | `{name, email, message}`; 202, 400 med fältfel, 429 vid fler än 5 per 10 min |
| GET | `/api/messages` | inkomna meddelanden; kräver header `X-Admin-Key` = `Admin:ApiKey` (avstängd om nyckeln saknas) |
| GET | `/api/health` | |

Sätt admin-nyckeln utan att lägga den i git, t.ex. `export Admin__ApiKey=...` eller `dotnet user-secrets`.

## Pretext-fallgropar

- Typsnittet måste vara laddat innan `prepare()`. `main.ts` väntar på `document.fonts.load(...)` och kör
  `clearCache()` efteråt.
- Kortens mått finns på två ställen: `M` i `masonry.ts` och `.card` i `style.css`. Ändra båda. Kontroll i
  webbläsarkonsolen: `__portfolio.grid.verify()` jämför förutsagd och verklig höjd per kort.
