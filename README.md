# Zone Zero

Plague Inc: The Cure on your own town. An infection is loose in a real city, mapped from
OpenStreetMap. You run the response district by district: test, curfew, quarantine, evacuate and
send response teams, watch the trains and buses bringing people in from outside, send scientists to
sick homes for samples, keep people's trust, and get a cure out before the city falls.

[DESIGN.md](DESIGN.md) is the source of truth for the game and the code's architecture.

## Run

```sh
npm install
npm run dev            # http://localhost:5173
npm run check          # typecheck + tests
npm run simulate -- --seed 4             # one headless run, minute by minute, nobody acting
npm run simulate -- --seed 4 --respond   # the same with a simple scripted player
npm run simulate -- --seed 4 --respond --every 60   # the scripted player acting once a minute
```

## Where the map comes from

The landing page offers:

- **Daily outbreak.** A city that changes every day, the same for everyone, including the seed. The
  last week's dailies can be replayed from *Previous days*. The city list is `src/map/daily.ts`.
- **Scenarios.** Hand-made missions on bundled maps with a fixed outbreak (`src/map/scenarios.ts`,
  maps in `public/maps/`). Add a map with
  `npm run fetch-map -- --id soho --name "Soho" --lat=51.5136 --lon=-0.1365 --size 1600`
  (pass negative coordinates with `=`), then give it a scenario entry.
- **Custom location.** A UK postcode, outcode or town (looked up via postcodes.io), or `lat, lon`
  anywhere, plus a 0.25, 0.5 or 0.75 mile radius for the final zone.

Live areas are downloaded from the public Overpass API (several mirrors, with retries) and cached in
IndexedDB. Best scores for each daily and scenario are kept in the browser's `localStorage`.

URLs are shareable: `?daily`, `?daily=2026-12-04`, `?map=york`, `?q=YO1 7HH&miles=0.5`. Add
`&seed=N` to replay an outbreak exactly.

## Deploy to GitHub Pages

The site is static and builds with relative paths (`vite.config.ts`), so it works from a project
page such as `https://<user>.github.io/zone-zero/`. `.github/workflows/pages.yml` type-checks, tests,
builds and publishes `dist/` on every push to `main`: in the repository's settings, set
**Pages → Source** to **GitHub Actions**. To build by hand: `npm run build`, then serve `dist/`.

Daily outbreak maps are built separately by `.github/workflows/dailies.yml`, at 00:05 UTC every
day. It runs `npm run fetch-dailies` over the `daily-maps` branch: each new day's map is fetched
once, maps older than a week are dropped, and the branch is force-pushed as a single commit (so it
holds only the current ~10 MB window, with no history). When anything changed it redeploys the
site, whose build copies that branch into `public/maps/daily/`. The game loads those instantly and
only downloads a daily live if its map is missing (e.g. when running locally).

## Controls

| Input | |
|---|---|
| Left-drag · WASD / arrows | Pan |
| Wheel · pinch | Zoom |
| Right-drag | Turn and tilt (Q / E turn 45°, V switches between 3D and the flat map, F fits the city) |
| Click | A district's sign or any building: that district's panel. A hospital: its own panel. A squad: select it. Empty ground: deselect |
| Shift+click · Shift+drag | Add a squad to the selection · box-select squads |
| Right-click | Send the selected squads there |
| Space | Begin, then pause (the speed buttons are in the top bar) |
| Click an amber or green (sick) home | Its card: send a scientist for samples, or terminate it |
| 1 · 2 · 3 | Command menu: Cure, Army, Virus |
| Click one of the dead | Army orders for its district |
| Esc | Deselect |

Click a message at the top of the screen to fly to where it happened. Runs are deterministic: the
same map, seed and actions always play out identically.

## Code layout

See [DESIGN.md](DESIGN.md#architecture). In short:

```
src/game/core/       machinery with no game rules: world, clock, events, pathfinding, movement
src/game/features/   one folder per system (city, infection, virus, zombies, squads,
                     scientists, transport, testing, measures, cure, campaign), each with its own types,
                     config, queries and feature (init + tick)
src/game/sim.ts      the composition root: the features in order, and the actions the UI can take
src/render/          three.js: camera, ground and district wash, buildings, figures, trees
src/ui/shell/        top bar, controls, selection, toasts, edge pointers, overlays
src/ui/features/     district card, command menu (cure, army, virus), home card, squads, signs
test/features/       one test file per feature
```

Map data © OpenStreetMap contributors, ODbL.
