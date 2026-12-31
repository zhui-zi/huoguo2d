# Cat Alley Hot Pot

[Play in the browser](https://hotpot.keita.cc/) · [Download the release](https://github.com/zhui-zi/huoguo2d/releases/latest)

A Chinese-language restaurant simulation built with TypeScript and PixiJS. Start with two tables, prepare multi-course orders, mix sauces, train four employees and open branches in 36 cities. Each city has a local guest, an eight-chapter story and a signature dish. The catalog contains 2,048 recipes in 64 groups and 48 discoverable sets.

Recipe research opens after three tables. Each trial spends coins, scrolls, its main ingredient and inspiration earned through service, harvests and deliveries. Check the batch preview before researching up to ten dishes in filter order. Trials use on-hand stock.

The garden opens after six tables. Drag seeds over empty beds or swipe across beds to repeat the first action. Water each bed once to shorten growth by 15 seconds. Crops continue growing while the restaurant is paused or offline.

![Restaurant service](docs/restaurant.webp)

<p>
  <img src="docs/portrait.webp" alt="Portrait service" width="30%">
  <img src="docs/order.webp" alt="Multi-course order" width="30%">
  <img src="docs/story.webp" alt="City story" width="30%">
</p>

## Development

Use Node.js 24 or newer and npm. Run from the repository root.

```sh
npm ci
npm run dev
```

The development and build commands pack the restaurant sprites into `.generated/`. The client uses WebGL and supports touch and pointer input in either orientation. Run `npm run build` to type-check and build `dist/`. Serve that directory at the origin root over HTTPS.

```sh
npm test
python -B -m unittest discover -s server -v
npx playwright install chromium webkit
npm run e2e
npm run e2e -- --browser webkit
```

Playwright builds and starts a local preview on port 5282. Set `GAME_URL` to test an existing deployment. Browser tests use isolated storage and intercept cloud requests. Relay tests use a simulated WebDAV service.

## Saves

Local progress uses `cat-alley:restaurant` in browser storage. Export a JSON file from the save tab before moving browsers or clearing local data. The client validates imports and migrates earlier schemas. Clearing a save removes local progress, backup and recovery data and disconnects the current cloud session.

Inspiration equals lifetime earnings minus `insightSpent`. Older saves start with zero spent and retain all learned recipes.

Optional Nutstore sync uses the game settings panel and a [third-party app password](https://help.jianguoyun.com/?p=2064). Connect to read the remote summary, then confirm an upload or download. Automatic uploads are opt-in and check for local changes every two minutes during play. Upload before switching devices. Reconnect after a reload. Cloud changes pause automatic uploads until the player checks the remote state again. The cloud file is `Huoguo2D/save.json`.

The static client needs the [same-origin relay](server/README.md) for Nutstore. Local saves, JSON import and export work without it.

## Content

- Append stable IDs in `src/groups.json` and `src/catalog.json`. Each `public/art/foodN.webp` has eight columns and four rows. Keep existing tile references stable.
- Keep guest, store, postcard, letter and quest indices aligned across `world.json`, `branches.json`, `postcards.json`, `path.json`, `quests.json` and `storylines.json`. Each city stores its own choices. The next opening prefers the least represented city.
- Define objectives in `src/quests.ts` and verify both outcomes in `tests/stories.test.mjs`. Update schema migrations and tests before changing saved fields.
- Author player-facing text with Gemini Helium during development. With PowerShell 7 and a process-local `GEMINI_API_KEY`, run `./tools/author.ps1 -PromptFile <brief>`. The helper writes JSON to stdout. Review it before adding it to the data files. The game runs without an authoring key or model calls.
- The bundled heading font is a subset of Ma Shan Zheng. Run `node tools/subset-font.mjs` with Python, fontTools and Brotli installed when the heading character set changes.

The build includes [the font license](public/shop-font-license.txt) and generates `third-party-licenses.txt` for bundled packages.
