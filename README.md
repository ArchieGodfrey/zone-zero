# Zone Zero

A zombie-outbreak city builder and tower defence on real streets. You run the city's response:
by day, expand ward by ward, build and upgrade defences and work the economy; at dusk the night's
wave is forecast with its route; at night it comes. Win by holding out for the relief column,
eradicating the infection, or researching a cure. The plan behind it is in
[docs/CITY.md](docs/CITY.md).

See [DESIGN.md](DESIGN.md) for the mechanics in detail and the ideas list.

## Run

```sh
npm install
npm run dev            # http://localhost:5173
npm run check          # typecheck + tests
npm run simulate -- --seed 1 --autopilot              # one headless run, narrated
npm run balance -- --seeds 16                          # many seeds in parallel (one per core) with a summary table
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
| Left-drag · two-finger scroll · WASD / arrows | Pan. A mouse drag that starts nearly straight sticks to that axis until it clearly turns; let go while moving to flick |
| Double-click | Zoom in there |
| Right-drag | Sideways rotates, up and down tilts between 3D and the flat map (Q / E turn 45°, Page Up / Down tilt, V jumps between the two) |
| Wheel · pinch | Zoom |
| Click | Select a squad, vehicle, defence (to upgrade or sell it) or whole building; click a ward's name for its panel; click a person or zombie for a card on what they're doing and feeling; click an alert ring or a find marker for a situation report |
| Shift+drag · R | Circle an area, up to 150 m (grows from where you press), for directives, plus the units in it; click a home for its own directive buttons |
| Right-click | Let go of everything: deselect and drop the current tool |
| Left-click with units selected | Send them there: squads hold it (or run supplies from a producing building), vehicles drive there; an empty van picks up a squad clicked. Shift+click queues the order after the current one |
| Click a unit | Selects it and the camera follows it, until you move the camera. The card at the bottom has its jobs: Move, Escort, Patrol, Gather, Scout. Hover over people with units selected to escort them |
| Shift+1–9 · 1–9 | Save the selected units as a control group · select it (twice: go there). The strip by the dock does the same by touch |
| Ctrl+Z | Take back the last order within 8 s (also the Undo button) |
| N | North up (or the compass button); free rotations settle onto the nearest 45° |
| 1 – 9 | Select · Barricade · Checkpoint · Squad · Demolish · Watchtower · Gun nest · Siren · Depot (grouped in the dock's Build and Units menus) |
| Tab · Shift+Tab | Next / previous of whichever chip above the dock is active. Hover a chip for a list of everything in it (click an entry to fly there and select it); click a chip to pin its list and make it what Tab cycles |
| B · U · C | Build, Units and Command trays (locked cards say how to earn them) |
| M · K · L | Politics (councils, Army powers, relief) · capabilities tree and plans in force · cycle map layers (Wards, Supplies, Threat, Vision, Plans) |
| V · F | 2D/3D · fit the city |
| Enter · Backspace | Confirm everything planned (builds, squads, crews, vehicles), or finish a patrol route or corridor · remove the last item |
| Space · Esc · O | Begin / pause · cancel (drafts first), or open the ☰ menu · debug overlays |

On touch screens: one finger pans, pinch zooms, twist rotates, tap selects and sends; the Area tool
(R) circles an area; hold a finger on anything for its tooltip. Phones held sideways get a compact
layout with the story panel as a drawer.

Click a message at the top of the screen to fly to where it happened.

Runs are deterministic: the same scenario (map + seed) and the same orders at the same ticks always
play out identically. **Restart scenario** (☰ menu or the end screen) starts the same seed again.
The ☰ menu (or `Esc` with nothing selected) pauses and holds the settings. Panels can be dragged by
their titles; the log in the bottom left can be minimised.
In development builds, `window.__zoneZero` exposes the running sim for console debugging.

## Code layout

```
src/map/      OSM conversion (shared by the browser and scripts), grid, daily city, geocoding, cache, loader
src/sim/      game rules, no DOM; one system per file; World holds the state; Sim is the facade
  config.ts     every gameplay tunable
  director.ts   the campaign: opening, nightfall, dawn review, win routes, endless, score
  unlocks.ts    every earnable capability and how it is earned; progress.ts secures buildings and researches
  abilities.ts  command abilities; plans.ts contingency plans, sectors and corridors
  zombies.ts civilians.ts squads.ts shelters.ts   the per-tick systems
  fields.ts     pathfinding maps (zombie / evacuation / hunt), rebuilt in slices across ticks
  hotspots.ts   zombie clusters and alerts for the camera and indicators
  events.ts     typed narrative events that the toasts, log and alerts read
  logistics.ts  work crews and construction orders; vehicles.ts and structures.ts alongside
src/render/   three.js: orthographic camera rig, ground and fog overlay, merged buildings, instanced
              people and trees, structures and vehicles, HTML badges, screen-space arrows
src/ui/       controls, HUD, toasts, inspector, perk/end-of-run modal, menu
test/         node:test suites (`npm test`); Node runs the TypeScript directly
```

Map data © OpenStreetMap contributors, ODbL.
