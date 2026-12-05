# Zone Zero: district by district

The city-builder direction (`docs/CITY.md`) works, but a new game shows everything at once. This
plan makes the start small and the loop obvious: one district, one night, one outbreak. Each new
system appears when it first matters. It also cuts the leftover systems that no longer pull their
weight.

## The loop

1. **Night (real time).** The game opens at dusk with one district: yours, fully discovered,
   with real fog all around its edge. An outbreak starts in a building somewhere on the map. If
   it is outside your district, its route is drawn as a clear red line from the side it enters,
   heading for your command post. Survive the night.
2. **Day (paused).** Time stops. Spend your district's resources: build, upgrade and repair,
   move people, and send exploration parties into neighbouring districts. When you are ready,
   press **Survive the night** (top centre, where the time controls sit at night).
3. **Dawn.** A short report on the night, then the day begins.

**Win** by expanding to every district and clearing every outbreak, or by finding a hospital and
researching a cure. **Lose** when your command post falls, or when too few of your people are
left.

## What changes

### 1. Phases

- **Day is a paused planning phase.** No clock runs; everything is placed, ordered and paid for
  instantly.
- **Night runs in real time** with the speed controls (pause, 1×, 2×, 4×) and ends at dawn.
- **The game starts at dusk.** The first night is only about the first outbreak: no policies, no
  politics, no exploration yet.
- At the top centre, **Survive the night** replaces the time controls during the day, and the
  time controls return at night.
- The virus mutates at nightfall and the night's wave arrives during the night, as now.

### 2. Districts and fog

- Districts are the wards that exist now. At the start you see **only your own district**,
  discovered completely: every building, every person, every store.
- Every other district sits under a **fog cloud**: nothing shows through it, not even its
  buildings. It is drawn as a soft dark mass, not as hatching.
- **Exploration parties.** By day, hovering over a district next to one you know shows a card with
  **Send a party**. You choose its size (small, medium or large). A bigger party costs more and is
  more likely to succeed, for example 50% / 75% / 90%. A party that fails loses some of its people
  and can be sent again.
- **The report.** A successful party removes that district's fog cloud. You then see its
  buildings, survivors, stores, damage and any outbreak, and a short report in the log.
- A discovered district is not yours yet. You can **look after it**: repair it, garrison it and
  fight its outbreak. Or you can **evacuate it**: lasso its homes and send the people to your
  shelters. **Annexing** it (as now, for authority) makes it yours: you can build in it and use its
  resources.
- **Politics and policies stay hidden** until the first new district is discovered. Their tabs
  then appear with a one-off hint.

### 3. Outbreaks and routes

- An outbreak starts in a **building** anywhere on the map, seeded per map. It might be inside your
  district or outside it.
- **From outside**, the zombies leave that district by the side facing yours and head for your
  command post. That route is drawn as a **clear red line** from that side, the same way as
  tonight's wave now.
- **Buildings in the way get broken into first.** A route through a street of homes or past a
  shelter stops at each occupied building on it, breaks in, then carries on. The route is a
  sequence of targets, and the line shows which buildings are on it.
- **This makes the choice about people.** Before night falls you can tell the homes on a route to
  shelter elsewhere (lasso, then *Go to shelter* or *Send to…*). Some people leave for the shelters
  and some stay home, depending on what you order. People in the way become a lure. Empty buildings
  are passed by.
- Barricades still turn the route, which redraws.

### 4. Resources by district

- **District stores, like Civilization's tiles.** Each district's resources come from its
  buildings: supermarkets and schools give supplies, police stations ammo, pharmacies and hospitals
  medicine. Your starting resources are what your first district holds.
- **A resource bar, top left**, starting with the district's name, e.g.
  `GEORGE HUDSON STREET · ▦ 420 ✦ 180 ✚ 30`. It shows the stores of the district you are building
  in: the selected district, or yours by default. Building or repairing in a district spends that
  district's stores.
- Lorries move stores between your districts along transport routes (see Decisions).
- The **shortages chip** is removed: the bar replaces it.

### 5. One build menu

- **Build** and **Units** become a single **Build** button. It opens a menu on the right with tabs:
  **Defences** (barricade, wall, gun nest, watchtower, siren), **Support** (depot, requisition
  post, testing tent, field hospital, food point, generator) and **Units** (squad, roles, vehicles).
- **Placement is instant.** A placed structure appears at once and its cost comes straight out of
  that district's stores. Work crews are no longer needed to build.
- **Clicking anything placed** shows its radius on the map (range, vision, lure) and opens its
  panel: upgrades, repair, upkeep and **Demolish** (with its refund).
- **Demolish leaves the menu and the dock.** It is an action on placed things only.

### 6. Units

- **Patrol car: patrols a whole district.** You click a district and it drives that district's
  streets in a loop, shooting and spotting.
- **Squad van: defends an area.** You click a spot and it drops its squad there to hold it, then
  waits nearby to move them on.
- Squads keep move, escort and gather, and gain **Hold district** (hunt within the district's
  borders).
- **Vision cones only at night.** By day there is nothing to hide, so units show only their
  selection rings.

### 7. Less on screen

- **The alerts row is removed** (the Tab chips for alerts, hordes, units, shelters and finds).
  Incidents still appear as cards at the top, and the log keeps everything.
- **The Command tray is removed.** Abilities that remain move into the Build menu's tabs or onto
  panels: curfew to the district panel, radio broadcast to the command post.
- **Cut list.** These systems are removed, unless a playtest says otherwise:
  - evacuation corridors
  - sectors
  - contingency plans
  - fallback lines
  - shelter roles
  - fireworks
  - close-a-bridge
  - firebreak
  - checkpoints
  - the bus
  - the helicopter
  - the decoy car
  - work crews
- **Kept but quieter:** councils and Army powers sit in Politics, which only appears once you
  discover a second district.

## Stages

1. **Clear the decks.**
   - Remove the alerts row, Demolish from the menu, and the Command tray.
   - Remove everything on the cut list.
   - Combine Build and Units into the right-hand menu with tabs, and make placement instant.
   - Show radii when a placed thing is clicked; Demolish goes on its panel.
2. **Phases.**
   - Start at dusk.
   - Day is paused, with **Survive the night** at the top centre; night is real time with speed
     controls.
   - Dawn report.
   - Vision cones only at night.
3. **Districts and fog.**
   - One district discovered and the rest under fog clouds.
   - Exploration parties with sizes and odds, and the report that lifts the fog.
   - Hide politics and policies until the first discovery.
4. **Outbreaks and routes.**
   - The outbreak starts in a seeded building.
   - A red route from the side it enters, heading for the command post.
   - Waves break into occupied buildings along the route in order.
   - Area orders to shelter elsewhere or stay home, and evacuating a district into your shelters.
5. **District resources.**
   - Per-district stores built from their buildings.
   - The resource bar at top left with the district's name; spending from the district you build in.
   - Repair actions; lorries between districts.
6. **Units.** Patrol cars patrol a district, squad vans defend an area, and squads get Hold district.
7. **Win and loss, tutorial, docs, balance, deploy.**
   - The win routes become expanding to every district with every outbreak cleared, or the cure.
   - Losing the command post or too many people loses the run.
   - Shorter tutorial and hints, docs, a balance pass, then deploy.

Each stage leaves the game playable with the tests green.

## Decisions

- **The relief column is dropped.** The aims are expansion and the cure.
- **Transport routes.** Discovering and annexing districts lets you set up transport routes between
  them: lorries carry stores along a road from one district to another. Routes run through the
  streets, so they can be attacked: a lorry caught on a route is lost with its load, and a route
  needs guarding (patrols, nests along it, barricades steering waves away). The route's road is
  drawn on the map, red where it is under threat.
- **The day is fully paused**, with unlimited actions limited only by resources.
- **Work crews are removed.** Repair is a button on the building, paid from its district.
- **Everything on the cut list is removed.** Content stays simple until the core loops are right.

## Playtest round 1

Changes from the first playtest of this design:

- **Labels.** Known districts are named only when zoomed well out. Unexplored labels sit on the
  fog cloud at each district's middle, so they stay put while the camera pans. Clicking one opens
  three party cards (small, medium, large); the large party always comes back.
- **No pre-placed units.** The game starts with no squads, cars or lorries. Lorries exist only as
  part of a transport route: setting up a route buys its lorry, and only the route is drawn.
- **No random carriers.** Outbreaks come from the scheduled first outbreak, the nightly waves and
  lab accidents. Researching the cure risks an accident at the hospital (about half the nights
  research runs), which lets a few infected loose there. The hospital panel shows the odds.
- **Unexplored districts are frozen.** Nothing simulates under the fog. Zombies on the march still
  cross it and still break into occupied homes beside their route.
- **No alerts from the fog.** Nothing that happens in an unknown district is announced.
- **The first outbreak is scouted.** It waits in its building for three to five hours after dusk,
  then sets off for the command post. Until a unit reaches it, its size and departure time show as
  `?`. A patrol car sent to it radios back a scout report with both.
- **Routes flow.** A route is a faint red road with chevrons flowing towards the command post.
  Occupied buildings the dead will break into pulse faintly red. Once the dead set off, the line
  disappears: they are the route now.
- **Night lights.** Street lamps and lit windows light small warm pools in the districts you know.
  The unwatched streets darken only at night.
- **The Area tool.** The cursor is a small circle; a click picks that small area, and a drag grows
  it. The card is four plain choices: Carry on, Stay home, Go to shelter, Send to. With a shelter
  order, the way a sample of its homes will walk is drawn, orange where it crosses a red route.
  Choosing Select or Build lets go of the area.
- **Units move on their own.** Units placed by day go straight to their posts; the map plays the
  trip back instead of drawing an arc. The arc stays on the cursor while aiming.
- **Tutorial.** It teaches scouting the outbreak with a patrol car, then clearing the homes on the
  route with the Area tool.

## Playtest round 2: back to the core loop

Too many systems were pulling against each other. This round strips the game back to one loop,
closer to Bloons TD: the route is the track, night is the round.

- **The run opens on a stopped day**, not at dusk. Plan around the red route, then press Survive
  the night. The night's wave (the first outbreak on night 1) sets off the moment night falls, and
  the night ends as soon as the last of its dead is down.
- **Every zombie walks to the command post.** Waves follow their route; anyone who turns beside a
  marching route falls in with it; any other zombie in a district you know walks its own way
  there. They break into the occupied buildings beside the route, judged from the route itself, so
  the red-pulsing buildings are exactly the ones attacked.
- **No vision or lighting.** Everything in a district you know is in view, and nothing under the
  fog is. Sight cones, street lamps, lit windows, the unwatched veil and the Vision and Threat
  layers are gone; night is only a tint. The dead marching under the fog show as red dots over
  it, so a wave is seen coming.
- **No scouting.** A wave's size and time are known from the start.
- **Nobody on the street by day.** People stay in by default. A shelter order by day empties its
  homes into the shelter at once, and anyone walking somewhere is already there at dawn. No
  private traffic, no survivor convoys.
- **Undo.** By day, Ctrl+Z (or the Undo button) takes back any action, one at a time back to
  dawn: placements, orders, parties, everything. At night it takes back only the last area order
  or move, for a few seconds.
- **Area orders can be picked again** by clicking their label on the map.
- **Less on screen.** The top-right stats (safe, sighted, panic, wards, explored, authority) are
  hidden. The left panel shows tonight's wave, how to win and how to lose; the Today's brief,
  Army, Virus and Capabilities sections are gone. The opening briefing is one paragraph.
  Newspaper headlines stay in the log.

## Status

All seven stages are built. The game starts at dusk with one district under real fog, the day is a
paused planning phase, the cut list is gone, and placement is instant. The scripted player
(`scripts/harness.ts`) explores one district a day and fortifies the wave's target, but loses all
8 seeds on days 3–5: it never clears the homes on a route or builds lanes, which is what this
design asks of a player. Balance needs a human playtest.
