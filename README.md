# Cat Alley Hot Pot

[Play in the browser](https://hotpot.keita.cc/) · [Download the release](https://github.com/zhui-zi/huoguo2d/releases/latest)

A Chinese-language restaurant simulation built with TypeScript and PixiJS. Start with two tables, prepare multi-course orders, mix sauces, train four employees and open branches in 36 cities. Each city has a local guest, an eight-chapter story and a signature dish. The catalog contains 2,048 recipes in 64 groups and 48 discoverable sets.

Returning diners rotate through 16 additional outfits. Twelve companions can share a table. The queue favors distinct guests and reserves every fifth arrival for the local story.

Each table gets its own menu order. Story requests and featured dishes come first. With enough choices, five of the first six recommendations match the guest's taste. Within each flavor, dishes from the last four paid orders move down the list. Categories with more than eight recipes support free batch changes. Filters, prices and selected dishes stay intact. The recipe catalog keeps its original order.

Recipe research opens after three tables. Choose a recipe, queue up to ten trials in filter order, or discover dishes by mixing ingredients in the test kitchen. Tap or drag in the main ingredient, then match the target strength with one or two distinct sides. Free trials stay in the selected category.

- Broths use the copper pot. Adjust the flame and taste in a gold band.
- Hot pot ingredients use the chopping board. Choose a cut and swipe down the guides in order.
- Snacks use the griddle or porcelain platter. Flip and finish both sides in the same band, or choose an arrangement and place three samples.
- Drinks use the tea counter. Stop at the marked fill level and stir three times.

Each gesture has a button alternative. Preview art keeps each station usable while individual images load or retry.

Each confirmed tasting spends the listed coins, scrolls, inspiration and main ingredient, plus one unit of each selected side. The queue previews fixed costs. Unfinished trials are free. Saved recipes retain the mixture and station readings. Earlier notes keep their original heat readings.

Game audio uses Web Audio and requests ambient mixing where available. Music and effects start on demand. Pausing, hiding the page or disabling both options closes the output. Browsers without Web Audio run silently.

The garden opens after six tables. Drag seeds across empty beds or swipe to repeat an action. Water to save 15 seconds or apply compost to gain four units. Rotation, compatible neighbors and favorable weather each add two units. The seed book lists nine crops, companion pairs and harvest milestones. Set a river trap with vegetables or noodles to catch fish. Crops and traps use real time, including while paused or offline.

After eight tables the order footer shows the optional dipping bowl, its bonus and any shortage next to the cook button.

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

Startup loads the current room and visible guests. Each outfit and companion has a separate sheet. The garden loads on entry. Small displays use thumbnails, and high-resolution backgrounds replace room previews in place. The kitchen includes a compact fallback for every station and ingredient sheet.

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

Inspiration equals lifetime earnings minus `insightSpent`. Older saves retain recipes, harvest totals and crop deadlines. Missing recipe notes and per-crop mastery counters start empty. Lifetime harvests unlock seeds.

Optional Nutstore sync uses a [third-party app password](https://help.jianguoyun.com/?p=2064) and the file `Huoguo2D/save.json`. Connect from the save settings. Confirm the first upload or choose which save to keep if the two differ.

On a private device, enable **Remember sign-in** to reconnect when the game opens. The browser compares both saves with the last successful sync before play starts. A change on one side updates the other. Divergent saves require a choice. Slow checks can be skipped. Disconnecting, importing or clearing a local save removes the remembered login and keeps the cloud file.

Automatic uploads during play remain optional. When enabled, the game checks for changes every two minutes. A changed cloud revision pauses uploads. Upload before switching devices to include recent progress.

The static client needs the [same-origin relay](server/README.md) for Nutstore. Local saves, JSON import and export work without it.

## Content

- Append stable IDs in `src/groups.json` and `src/catalog.json`. Each `public/art/foodN.webp` has eight columns and four rows. Keep existing tile references stable.
- Keep guest, store, postcard, letter and quest indices aligned across `world.json`, `branches.json`, `postcards.json`, `path.json`, `quests.json` and `storylines.json`. Each city stores its own choices. The next opening prefers the least represented city.
- Define objectives in `src/quests.ts` and verify both outcomes in `tests/stories.test.mjs`. Update schema migrations and tests before changing saved fields.
- Author player-facing text with Gemini Helium during development. With PowerShell 7 and a process-local `GEMINI_API_KEY`, run `./tools/author.ps1 -PromptFile <brief>`. The helper writes JSON to stdout. Review it before adding it to the data files. The game runs without an authoring key or model calls.
- The bundled heading font is a subset of Ma Shan Zheng. Run `node tools/subset-font.mjs` with Python, fontTools and Brotli installed when the heading character set changes.

The build includes [the font license](public/shop-font-license.txt) and generates `third-party-licenses.txt` for bundled packages.
