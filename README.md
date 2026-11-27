# Portfölj

Oscar Johanssons portfölj. ASP.NET Core-backend och en Vite/TypeScript-klient med three.js och Pretext.

- Hero: ett three.js-klot (shader med simplex-brus). Namnet och introt flödar runt klotet rad för rad med
  Pretext (`layoutNextLineRange`). Dra i klotet så flyttar sig texten varje frame, utan att DOM:en mäts.
  Klotets viloläge väljs genom att testa ett rutnät av positioner och behålla den där namnet inte bryts om.
- Projekt: masonry-rutnät där varje korts höjd räknas fram med Pretext (`prepare`/`layout`,
  `measureNaturalWidth` för taggarna) innan kortet placeras. Filtrering och resize är ren aritmetik.
- Backend: minimal API i .NET 9 som serverar innehållet från `Content/portfolio.json` (laddas om när filen
  ändras) och sparar kontaktformuläret i SQLite med EF Core (validering, honeypot, rate limit).

## Struktur

```
src/Portfolio.Api/          ASP.NET Core (net9.0)
  Content/portfolio.json    all text på sidan, redigera här
  Program.cs                endpoints
  wwwroot/                  byggd klient (genereras, ignoreras av git)
  App_Data/portfolio.db     kontaktmeddelanden (skapas vid start)
client/                     Vite + TypeScript
  src/scene.ts              three.js-klot och stjärnfält
  src/flow.ts               Pretext-textflöde runt en cirkel
  src/masonry.ts            Pretext-mätt projektgrid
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

## API

| Metod | Väg | |
|---|---|---|
| GET | `/api/portfolio` | allt innehåll |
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
