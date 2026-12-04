# Zone Zero design

You are the **Director of Civil Contingencies** for a city where a violent infection has broken out.
You don't control people directly. You set **public directives**, open **shelters**, deploy
**squads** and build **barricades and checkpoints**, all from a limited stock of four resources,
while the press and the public react to every decision. Each run is one incident, played out over
several **days** (stages). Each day the cordon is pushed further out.

The design rests on one tension: **every way of protecting people exposes them to something else**.

| Directive | Protects against | Exposes to |
|---|---|---|
| Stay at home | Panic; rations (homes feed themselves); being noticed (homes are quiet) | Homes are weak. Near an outbreak, zombies break in and a whole household turns at once |
| Go to shelter | Shelters can be walled, guarded and screened | The walk there; shelters are loud targets and eat rations |
| Evacuate | Leaving the zone is permanent safety | Panic; streets full of people; infected evacuees breach the cordon unless screened |

---

## 1. Structure of a run (v3: one continuous incident)

The whole map is inside the cordon from the start, but almost all of it is under **fog**. You know
the street plan and where public buildings are, but not who is alive, where the infected are or
what's been left behind. Time runs on a **day/night clock** (2 in-game minutes per real second, so
a day lasts 12 minutes at 1×), from 06:00 on day 1.

1. **Briefing (paused)** at the very start: the reported outbreak, your command post, the Minister's
   request, and your starting stock.
2. **Day**: people move freely, zombies are sluggish, and visibility is good. This is the time to
   scout, collect supplies, move people and fortify.
3. **Dusk (19:00–21:00)** fades into **night (21:00–05:00)**: zombies are faster, hungrier and
   roam toward occupied homes; vision shrinks unless something is lit. **At each nightfall the virus
   mutates** and new nests break out somewhere in the fog.
4. **Dawn (05:00–07:00)**: the **dawn review**. The Army grades your district against the others
   (standing), the Minister's request is judged and a new one set, and a **commendation** is
   offered. You pick it whenever you like; nothing pauses.
5. **Win**, by any of three routes, each with its progress shown under *Ways to win* in the story
   panel:
   - **Hold out** until the Army's relief column arrives at 06:00 on day 8 (a week).
   - **Eradicate**: no zombies and no carriers anywhere, any time from day 4. About 0.6% of the
     population starts out carrying the infection unknowingly, scattered across the city with
     incubations of one to six days, kept away from the cordon, so eradication means finding them: shelter people in
     buildings that screen arrivals (screening now detains carriers, each a sample for the lab),
     sweep with K9 teams and testing tents, and clear buildings. The panel shows carriers found
     against an estimate of those still hidden. Progress is also the
     outbreaks contained so far (unconfirmed reports included).
   - **Cure**: secure a hospital, gather **samples** (quarantined carriers, cured patients, sealed
     homes that turn, and some zombies put down), and let the staffed hospital research them, using
     medicine. Research can't outrun samples (12 for a cure); at 50% a vaccine unlocks *Vaccinate an
     area*; at 100% *Release the cure* (40 medicine) wins.
   **Lose**: 12 breaches in one day, or fewer than a quarter of the population still safe.
   After any win the end screen offers **Keep going (endless)**: the same city carries on with no
   further win checks, until it falls.

There is no expanding cordon and no pause between days. Progress comes from what you find in the
fog, the standing you earn with the Army, and the commendations you collect.

## 1a. Determinism and replays

Every run is a **scenario**: map + seed. The seed fixes the outbreak sites, hidden carriers, the
order of mutations, the nests each night, where supplies are hidden, the rival districts and every
random roll. The simulation runs in fixed 1/20 s ticks and never reads the wall clock, so **the same
scenario plus the same actions at the same ticks always plays out identically**.

- Every player action is recorded with its tick in an action log.
- **Restart scenario** (in the ☰ menu or on the end screen) starts again with the same seed. Daily
  outbreaks share a seed for everyone. The log is what makes headless replays and tests possible.
- A test plays two runs with the same seed and actions, and checks they end in identical states.

## 1b. Time of day

`light` goes from 1 (day) to 0 (night) through dusk and dawn. `dark = 1 − light`.

| | Effect at full dark |
|---|---|
| Zombies | +35% speed, attack 30% faster, sense people 20% further; aimless ones **roam toward occupied homes** instead of loitering |
| Vision | Radii shrink to 45%, except around **floodlit** shelters (upgrade, needs the floodlights find) and squads with **night vision** |
| Squads | −15% accuracy without night vision |
| Civilians | Walk 15% slower (by day 10% faster) |
| Panic | Gains +30% |

On screen the sun crosses the sky with the clock (east at 05:00, south at noon, west at 21:00), low
and orange at either end so shadows stretch; the moon takes the same path overnight. Dawn and dusk
add a warm colour wash. Fog of war: never-seen ground is black, remembered ground and buildings a
cool grey memory, and a pale rim marks where sight ends.

## 1c. Vision and fog of war

A vision map is rebuilt twice a second from everything that can see. Squads and patrol cars see in
a **cone**: 1.6× their radius within 55° either side of where they're looking (their direction of
travel, or a slow scan either side when standing), and 0.45× all round. The cones are drawn on the
ground. A unit standing still turns to face any zombie it can **hear** (within 25 m, even behind
it) or one in sight that is closing in, and keeps facing it for 3 s instead of scanning. Everything
else sees a circle:

| Observer | Radius (day) |
|---|---|
| Command post | 60 m |
| Squad | 45 m |
| Occupied shelter | 30 m (50 m, and full at night, when floodlit; floodlit shelters watch even when empty) |
| Checkpoint | 30 m |
| Person on the street | 10 m |
| Recon drone (army) | 220 m for 60 s |

People indoors don't count as observers. If they did, thousands of homes would light the whole
city and there would be no fog. As residents head home, the city goes dark.

Cells ever seen are **explored**. The map is drawn in three states: **unexplored** (black),
**explored but unwatched** (dim, darker at night) and **visible**. **Zombies are only drawn, counted,
alerted on and shown as threat where they are visible.** When zombies drop out of sight, a fading
"last seen" marker stays for 15 s. The top bar shows zombies *sighted*, not the true count.

Zombies can therefore build up unseen in empty or unwatched districts, which is why keeping people
spread (as watchers) and scouting with squads matter.

## 1d. The virus mutates

At each nightfall one mutation from a seeded shuffle is applied and announced by the lab (log and
headline):

| Mutation | Effect |
|---|---|
| Runners | 35% of new zombies move 50% faster |
| Pack hunters | Aimless zombies gather into packs of 8+ in the dark before moving on targets together |
| Stalkers | Zombies route around anything that can see them, approaching through unwatched streets toward unwatched homes |
| Brutes | Zombies take two hits |
| Long incubation | Carriers take 60% longer to turn, so they spread further before showing |
| Nightborn | Night bonuses are doubled |

The pack and stalker behaviour run through a **lure map**, a pathfinding map that aimless zombies
follow. It's seeded from pack gathering points or unwatched occupied homes, and with stalkers it
adds a cost to every visible cell.

## 1e. Exploration finds

About one find per 0.08 km² is hidden in buildings, with better rewards further from the command
post. A find is **discovered** only by scouting (a squad within 45 m, the command post, a drone or intel),
not by passing civilians. It is **collected** when a squad reaches it (right-click the building with
squads selected):

| Find | Reward |
|---|---|
| Supply cache (55%) | A bundle of one or two resources; richer further from HQ |
| Survivors (20%) | A group holed up inside: they become residents of that building, ready for your directives (+standing) |
| Intel (15%) | Reveals the largest unseen horde for 45 s |
| Equipment (10%, each once) | Floodlights (shelter upgrade), Radios (+30% vision), Vehicles (squads 40% faster, carry 50% more), Night vision (squads ignore darkness) |

## 1f. Standing with the Army

You're one of five districts competing for limited military help. Rival districts' standing grows
on seeded curves; yours comes from **evidence and results**:

| Raises standing | Lowers standing |
|---|---|
| +0.5 per zombie sighted for the first time (documented evidence) | −5 per breach |
| +0.2 per zombie killed in view | −10 for civilians killed by an air strike |
| +1 per carrier quarantined at a checkpoint | |
| +1 per survivor found | |
| Dawn review: up to +40 for the share of the population still safe, −1 per 5 points of peak panic, +20 for the Minister's request | |

Standing is spent on **one-off requests**, some of which need a high national priority (rank):

| Request | Cost | Rank | Effect |
|---|---|---|---|
| Recon drone | 20 | — | Reveals a 220 m radius for 60 s (targeted) |
| Supply drop | 35 | — | +120 materials, +80 rations, +120 ammo, +10 medicine at HQ |
| Medical team | 45 | — | +25 medicine; every shelter treats the infected for 3 min |
| National Guard | 70 | Top 3 | Three elite squads (14 HP, +20% accuracy, own ammo) for 4 min (targeted) |
| Air strike | 90 | Top 2 | After an 8 s warning, kills everything within 45 m: zombies, people on the street, and homes within 30 m (targeted; costs standing for civilian deaths) |

Each request has a cooldown. The liaison panel (`A`) shows the national ranking and what you can
afford.

## 2. People

The population lives in buildings. A typical day-1 zone holds ~750 residents, a full map ~5,000.
Most are **residents inside homes**, kept as a count per building rather than as moving agents. They
become agents on the street only when they leave: a directive tells them to, panic drives them out,
or their home is broken into. This makes stay-at-home cheap to simulate and means the street
population (the part you see moving) reflects your decisions.

### Street civilians: intents

Every civilian on the street has one **intent**, shown by colour and, when moving, a chevron in
their direction of travel. When zoomed out, groups with the same intent get a single arrow with a
headcount.

| Intent | Colour | Behaviour |
|---|---|---|
| Out and about | Pale grey | Wanders at walking pace. At the start of a day ~10% of people are outside; they act on the directive after 5–25 s |
| Heading home | Soft blue | Walks (runs if panicked) to the **nearest** intact home and goes in. Under stay-at-home, people duck into whichever building is closest, not their own |
| To shelter | Teal | Goes to the nearest open shelter, or the one they were **sent to** |
| Evacuating | Amber | Goes to the cordon edge, or to a **checkpoint** if any exist |
| Fleeing | Violet | Saw a zombie within 20 m: runs directly away for 4 s (8 s when panicked), then re-reads the local directive |
| Symptomatic | Orange | The last 3 s of incubation; staggers at a third of normal speed |

Calm people walk (1.4 m/s). Panicked people and anyone fleeing run (2.0–2.9 m/s). This means a calm
evacuation is slow and exposed, and a panicked one is fast but chaotic.

A bite starts a 6–14 s incubation. The victim keeps following their intent, so they can carry the
infection into a home, a shelter or across the cordon. That's the main way a well-defended area
falls.

### Homes

Every non-public building is a home with `residents`, `HP = 6 + 4 × levels` (max 40) and one front
door: the cell beside its walls nearest a road (by walking distance). Public buildings get one door
per 600 m² of footprint, up to four, kept apart so they face different ways. Doors are drawn on the
walls with a mat outside; that is where people go in and out and where zombies gather to break in.

- **Quiet targets.** Zombies notice an occupied home only if they're within about 150 m of it. Street
  people and shelters are noticed from about 330 m. (In the pathfinding, home doors start with a cost
  penalty.) Staying home is safe away from an outbreak and dangerous next to one.
- **Break-in.** Zombies at a door deal 1 damage per second each. At 0 HP the home is **breached**:
  half the residents turn (up to 12 zombies), the rest flee onto the street (up to 20), and the home
  is dark from then on.
- **Hidden infection.** An infected person who goes indoors turns there later and breaches the home
  from inside.
- **Everyday life.** By default the city carries on: each resident pops out on an errand now and
  then (less by night, never once people are uneasy), walks to the nearest shop or public building,
  spends a moment there and walks home again. Every trip out is a chance to be bitten, so *Stay
  home* is a real choice.
- **Leaving.** Under a shelter directive, a home sends out one resident every ~0.6 s,
  so a large block drains over a minute or two.

---

## 3. Directives (the government layer)

The city carries on with everyday life unless told otherwise; there is no city-wide order, because the job is to
keep calm and contain the threat, not empty the map. **Area directives** are painted by circling an
area (at most 150 m in radius) or clicking a home, and choosing *Carry on* (everyday life),
*Stay home*, *Go to shelter*, *Send to …* (a specific shelter) or *Clear*. There is no evacuation
order: people still leave the city by themselves when panic runs high. Each applies to the homes and street
civilians inside the area, now and later, and keeps an outline and label on the map.

## 3a. Outbreak sites

Every outbreak is marked until it is contained: the first one, nightfall nests, carriers turning in
homes, shelters or buses, and people turning in the street. Ones the player saw are pinned exactly
(60 m); ones that happened in the fog show as an *unconfirmed reports* search area (140 m, drawn up
to 70 m off the real spot). A site is contained once no zombie at all, seen or not, has been within
it for 20 s; the player is told. The sighted count gains a "+" (and "more out there") while any
zombie is still unseen, without saying how many.

Typical play: set *Go to shelter* or *Stay home* around the outbreak during the briefing, keep
the streets near it at home, and widen the area as the outbreak moves.

## 4. Panic

`Panic` is a public meter from 0 to 100. It is the cost of drastic action and of failure.

| Raises panic | |
|---|---|
| Evacuation order | +8 zone-wide; +0.04 per home in an area (max +8) |
| Shelter order | +2 |
| A bite | +0.1 |
| Someone sees a zombie | +0.02 |
| Home breached | +1.5 |
| Squad overrun | +3 |
| Shelter overrun | +8 |
| Breach of the cordon | +2 |
| Rations run out | +6, then +0.5 per second while starving |

| Lowers panic | |
|---|---|
| Quiet period (no incident for 8 s) | −0.25 per second |
| Each active community building | +0.05 per second to that decay (max +0.3) |
| A stay-at-home order | −2 (at most once a minute) |

| Band | Effects |
|---|---|
| Calm (0–30) | Full compliance; people walk |
| Uneasy (30–60) | People run; a few residents under stay-at-home leave for shelters on their own |
| Panicked (60–85) | Residents self-evacuate at a rate that rises with panic; screening misses 30% of the infected; fleeing lasts twice as long |
| Riot (85+) | Self-evacuation surges; production halves (workers stay home) |

The press reports panic changes and big events as **headlines**, styled as a newspaper and at most
one every 20 s.

---

## 5. Resources: local stores and lorries

Five resources (materials, rations, ammo, medicine, fuel), held **where they are**. Every public
building has its own store, sized to its kind and capacity when it opens (`STORES` in config: a
supermarket is full of food, a hardware store of materials, a police station of ammo, pharmacies and
hospitals of medicine, a fuel station of fuel; every shelter also keeps a small larder). Nothing is
produced: stores only run down, apart from a workshop turning salvage into materials. New supplies
arrive at the **command post** (HQ) from the dawn resupply, airdrops and finds.

- **Orders are paid from the command post's store** (`World.stock`), shown in the tray headers. There
  is no resource bar; the top bar shows how many buildings are running short.
- **Each shelter feeds its own people** from its own store. One that runs out goes hungry: people
  leave and panic rises. Treatment uses that building's medicine, its guards its ammo.
- **Squads** carry a magazine plus a spare pack, and top up at any building with ammo nearby. A
  squad that runs dry falls back to a base to rearm. **Vehicles** have their own fuel tank (cars
  their own ammo too) and refill at any building with fuel; a stranded one waits for a lorry.
- **Gun nests, field hospitals and food points** hold their own stock, started from what went into
  building them.

**Lorries** (two at the start, more from the Units tray) move supplies by themselves. Each building
*wants* an amount of each resource: food for half a day of its current headcount, medicine if it
treats, ammo if it is armed, a working stock at the command post and depots. Every couple of seconds
each idle lorry takes the best trip from a building with spare to one short of what it wants,
weighted by urgency, priority and distance. The player steers them from a building's **Supplies
tab**: per resource **Off** (leave it alone), **Normal** or **High** (want twice as much, served
first), and **Send ▸** to draw a **standing route** to another building. Routes are driven by road
around barricades (blocked when there is none), keep their destination stocked to a level the player
sets, and can have a lorry of their own.

---

## 6. Public buildings: shelters with capabilities

Every hospital, police station, fire station, school, pharmacy, supermarket, hardware store and
community building (place of worship, community centre, library, town hall) inside the cordon is a
shelter. Each has a **capability from the start**, so the map itself shapes your strategy.

| Building | Capability | Produces |
|---|---|---|
| Hospital | **Treatment ward**: infected arrivals are cured (1 medicine each). Capacity ×1.2. Often where the outbreak starts | Medicine 0.08/s |
| Police station | **Stationed squad** deployed when the zone opens. Armed guards Lv 1 | Ammo 0.5/s |
| Fire station | **Fire crew**: repairs barricades within 90 m (0.5 HP/s per cell, up to 20 cells) | Materials 0.2/s |
| Supermarket | Food store | Rations 0.9/s |
| Hardware store | Building supplies | Materials 1.0/s |
| Pharmacy | Can open a **dispensary** (treatment ward) as an upgrade | Medicine 0.15/s |
| School | Capacity ×1.6 | Rations 0.15/s (canteen) |
| Community | **Calming**: speeds up panic decay | — |

Every shelter has HP (80 × walls bonus × modifiers), regenerates 0.5 HP/s when it hasn't been
attacked for 6 s, and can be upgraded:

| Upgrade | Cost | Effect |
|---|---|---|
| Walls Lv 1–3 | 60 / 120 / 200 materials | +75% max HP per level |
| Guards Lv 1–3 | 60 / 100 / 160 materials + 30 ammo | Shoot zombies within 22 m (1 ammo per shot) |
| Screening | 50 materials | Turn the infected away at the door (misses 30% when panicked) |
| Dispensary (pharmacy only) | 60 materials + 5 medicine | Treatment ward |
| Repair / reclaim | 0.5 materials per HP / 75% of max HP | Restore HP / reopen after being overrun |

Shelters are noisy: zombies sense them from about 270 m. Infected occupants who turn inside start
an outbreak there: 30% of occupants become zombies. An overrun shelter releases half its occupants
as zombies and the rest as fleeing survivors.

---

## 7. Squads and missions

A squad (four soldiers, drawn as a formation when zoomed in) costs 80 materials and 40 ammo. It has
8 HP, a 30-round magazine topped up from central ammo, a 24 m range with line of sight, and climbs
barricades.

| Mission | Behaviour |
|---|---|
| **Defend** (default) | Holds a post and hunts any zombie within 120 m of it, then returns |
| **Supply run** | Loops: walk to a building, load for 3 s (up to 60 of its local stock), walk to HQ, unload. Shoots on the move. Waits at the building if the stock is low. Falls back to defending if the building is lost |

Circle several squads to give them all the same order. *Defend here* spreads them in a ring around
the point.

## 7a. Logistics: crews, bases and travel time

Nothing appears where you click. With **Confirm placements** on (the default, in settings), each
placement is drafted first: it shows on the map, its cost shows under the resource chips (red if you
can't afford it), and a bar above the dock lists everything planned. **Enter** confirms all of it,
**Backspace** undoes the last one, **Esc** discards them. Confirmed orders are paid for up front and
then have to get there:

- **Work crews** (2 at the start, 40 materials each) walk out from the nearest **base** (the HQ or
  a supply depot) and build orders one at a time, nearest-queued first: 1.2 s per barricade cell,
  12 s for a checkpoint, 5–20 s for a structure. More crews build in parallel. Unbuilt orders show
  as blueprints; demolishing one refunds it in full. Crews climb barricades, have 4 HP, and draw
  zombies like anyone on the street.
- **New squads** form up at the nearest base and march to the post you clicked.
- **Supply runs** unload at the nearest base, so a forward depot shortens them.

## 7b. Standing orders and bases

Units react on their own by rules the player can change in their panel:

| Unit | Order | Options |
|---|---|---|
| Squad | Stance | **Hunt** within 120 m of its post (default), strafing sideways at half speed while firing and backing off inside 8 m · **Hold** the post, standing to shoot what comes in range |
| Squad | When badly hurt | **Fall back** (default): at 35% HP it retreats to the nearest base, heals 0.15 HP/s once unhurt for 5 s, then returns to its post · **Stand** |
| Patrol car | On the way | **Stop and fight** (default) · **Press on**, fighting only on arrival. Either way, a moving car runs down any zombie in its path (2.4 m), losing 0.5 HP for each |
| Patrol car | On arrival | **Patrol** (default) · **Hold** |

Bases are the command post, supply depots, and open police and fire stations you've found. New
units set out from the command post; while the Units tray is open (or a squad is being placed) every
base shows a marker on the map, and clicking one sends new units out from there instead.
Vehicles drive road routes (open ground costs six times as much), smoothed into straight runs.

## 7c. Vehicles

Commissioned at the HQ, driven by road only (they can't climb barricades), burning fuel while
moving. Out of fuel, a vehicle stops where it is until fuel comes in.

| Vehicle | Cost | Speed | Role |
|---|---|---|---|
| **Patrol car** | 40 materials + 20 fuel | 9 m/s | Drives where you send it, then **patrols** the roads within 90 m of that spot, pausing 4 s at each stop. Its two officers stop the car to shoot any zombie within 18 m (45% accuracy, one round per 1.2 s from central ammo). Scouts with a sight cone (see 1c), collects finds |
| **Squad van** | 60 materials + 25 fuel, plus a squad | 8 m/s | Comes with a squad aboard: right-click where to take it; the squad gets off and takes up its post there, and the van returns to base. Squads recruited while an empty van is parked at a base ride in it. Right-click a squad with an empty van selected to collect it |
| **Bus** | 80 materials + 30 fuel | 6.5 m/s | Right-click near homes: loads 2.5 people/s (street first, then the nearest homes within 60 m), up to 30, drives them out through the nearest checkpoint (screened) or the cordon (carriers breach), then returns until nobody is left |

A carrier on board who turns damages the bus; an overrun bus scatters its passengers.

## 8. Barricades, checkpoints and structures

- **Barricades** (3 materials per 3 m cell): block civilians completely. Zombies bash through
  (30 HP) only when going around would cost more than about 180 m of walking. Fire crews repair them.
- **Checkpoints** (60 materials, must be within 25 m of the cordon edge): once you have any,
  evacuees go to the **nearest checkpoint** instead of any point on the edge. There they are
  screened: symptomatic people are always caught, incubating ones 60% of the time. Anyone caught is
  quarantined, which is neither saved nor a breach. Checkpoints turn evacuation from a breach risk
  into a controlled flow, at the cost of longer walks and crowds at one spot. When the cordon moves
  out, stranded checkpoints are dismantled for half their materials.

| Structure | Cost | Effect |
|---|---|---|
| **Watchtower** | 50 materials | Sees 70 m all round, unaffected by night |
| **Gun nest** | 60 materials + 20 ammo | Shoots zombies within 26 m from central ammo; the noise draws zombies a little |
| **Supply depot** | 80 materials | A forward base for crews, new squads and supply runs |

Demolishing a structure refunds half its cost.

**Sirens** belong to buildings: any open shelter can *Sound the siren* (25 materials). For 60 s every
zombie within about 480 m of street walks to its door, ignoring everything but prey in reach; then
it needs 120 s to recharge. Lure hordes away from people, or into a gun nest.

---

## 9. Minister's requests (secondary objectives)

One per day, picked at random (seeded):

| Request | Condition |
|---|---|
| Keep calm | Panic never exceeds 50 today |
| No shelter lost | No shelter is overrun today |
| Protect homes | Fewer than `3 + 2 × day` homes breached |
| Keep the city running | Evacuate under 15% of the residents in the zone |
| Hold the line | No breaches today |

Meeting it gives +100 materials, +50 ammo and +250 score.

## 10. Commendations (perks)

Reinforced barricades (+50% HP) · Marksmen (+15% accuracy) · Quartermaster (squads −30% cost) ·
Logistics corps (supply runs carry double) · Fortified shelters (+50% HP) · Scavengers (+50%
production) · Fitness drive (+15% civilian speed) · Volunteer militia (2 free squads at HQ) ·
Supply drop (+150 materials, +150 ammo, +60 rations, +10 medicine) · Broadcast authority (panic
gains −40%) · Field hospitals (every shelter treats the infected).

---

## 11. Presentation

### Camera

- **Isometric by default**: a three.js orthographic camera at the classic isometric angle, with
  buildings extruded from OSM levels, lit by a sun that casts shadows and fades to moonlight.
  Roofs show state at a glance (lit occupied homes, dark empty ones, red breached ones, teal or
  amber tint under directives); shelters have coloured roofs and an **icon badge** (cross, star,
  flame, cart, pill, mortarboard, house, hammer) with headcount, HP bar and local-stock bar.
- `V` tilts smoothly to a north-up top-down view; right-drag or `Q`/`E` rotate. Both are just camera
  moves, so rotating costs nothing.

### Layers

| Layer | Contents |
|---|---|
| Ground | Roads, water and parks (unlit, tinted for the time of day); a shadow catcher; one per-cell texture for fog, directive tint and **threat tint**; the cordon line; selection rings, paths, blueprint outlines and alert pulses |
| Scene (lit, depth-tested) | One merged building mesh (state as per-building vertex tint), instanced trees, barricades, checkpoint booths, people, structures, vehicles, blueprints |
| Overhead (drawn on top) | People seen through walls, group intent arrows, gunfire, selected building outline |
| HTML | Shelter, HQ and find badges |
| Screen canvas | Off-screen alert arrows, the selection ellipse |
| Colour grade | A warm full-screen wash at dawn and dusk |

### Detail and performance

- **People are one instanced draw:** civilians coloured by intent, red hunched zombies with a ring at their feet, blue squads of
  four, orange crews. Figures never shrink below ~9 px tall, so crowds read when zoomed out.
- **Few draw calls:** the map, buildings and trees are each built once into single meshes.
  Because residents are counts, the moving population stays in the hundreds to low thousands.

### HUD

- **Top bar:** the four resources with rates; people (home · street · sheltered · evacuated);
  zombies; panic meter with band; breaches; day and clock; speed.
- **Left:** the event log with the zone directive selector and today's request with live status.
- **Right:** the inspector (shelter, squad or home).
- **Bottom:** tools, plus a contextual **order bar** for the current selection.
- **Top centre:** incidents only (danger, nightfall) as one card per kind, counting up on repeats, plus The Courier for government orders (evacuation, shelter and stay-home orders, air strikes, the relief column). Each kind of incident has one icon and colour, shared by its card, its map pin (which beats when critical), its screen-edge arrow and the log. A slow red edge pulse runs while anything critical is happening. Feedback on your own orders ("not enough materials") shows briefly above the dock; confirmations, discoveries and other press coverage go to the log. Spotted finds are pins on the map with edge arrows; hover for what's there and how to collect it.
- Detailed statistics only on the commendation and end-of-run screens.

### Controls

| Input | |
|---|---|
| Left-drag, two-finger scroll, WASD / arrows | Pan |
| Right-drag sideways, `Q` / `E` | Rotate |
| Left-click | Select a unit or building (a home offers its own directive buttons) |
| Shift+drag | Circle an area: it grows from where you press out to the pointer. A card under it offers the directives; once given, the area keeps a coloured outline and a label on the map |
| Mouse wheel, pinch | Zoom (speed in settings) |
| `1`–`9` | Select, Barricade, Checkpoint, Squad, Demolish, Watchtower, Gun nest, Siren, Depot |
| `Tab` | Next of the kind chosen above the dock |
| `Space` | Begin the day, then pause |
| `V`, `F` | Toggle view, fit |
| `Esc` | Cancel; with nothing to cancel, open the ☰ menu (pauses; restart, settings) |
| `O` | Debug overlays |

---

## 12. Simulation architecture

- `World` holds the state; each system is a function over it (`homes`, `civilians`, `zombies`,
  `squads`, `shelters`, `checkpoints`, `panic`, `directives`, `fields`). `director` runs days and
  outcomes. `narrative` holds briefing and headline text. `Sim` is the facade the UI calls.
- **Pathfinding maps** (multi-source Dijkstra with per-source starting costs):

  | Map | Sources |
  |---|---|
  | Zombie | Street people, squads, shelters (+150), occupied homes (+650), limited to cells near zombies |
  | Home | Intact home doors |
  | Shelter | Open shelter doors |
  | Exit | Cordon edge, or checkpoints |
  | Per-shelter | That shelter's doors, cached for *Send to* orders |
  | Hunt | Zombies, limited to a squad's reach |

  Rebuilds share a per-tick budget and are double-buffered, so they never stall a frame. Squads use
  A* for single trips.
- The simulation has no DOM access, so it can move to a Web Worker behind the `Sim` facade when
  maps grow past 0.75 miles.

## 13. Unlocks: earning new capabilities

Most of the toolkit starts locked and is earned during the run (`sim/unlocks.ts` is the registry;
each unlock lists every way to earn it, and the first one met grants it). Capabilities aren't tied
to days: anything can be earned at any time, once what it builds on is held (`requires`); earned
early, it waits for its prerequisites and arrives with them. Trays show only what has been earned,
plus a card pointing to the tree; the Command tray appears with its first unlock. *Capabilities* (K) lists
everything, with progress towards each way of earning it.

| Source | How |
|---|---|
| Securing a building | Select a squad and click the building: it goes in and clears it, taking longer the bigger the building (`clearing.ts`). While inside it finds carriers hiding among the people there; clearing an overrun building reclaims it. Standing beside a building does nothing. Each kind teaches its own: police → K9, curfew, sealing homes; fire station → firebreak, closing bridges, noise traps, fallback lines; hospital → research, field hospital; community centre → radio, tip line, neighbourhood watch, militia; and so on |
| Army standing | Total standing ever earned: snipers 40, K9 90, thermal cameras 120, armoured carrier 150, helicopter 220 |
| Dawn doctrine | The dawn commendation offers two doctrine cards alongside the perks |
| Equipment finds | Flares → fireworks, generators → floodlit generator, thermal cameras |
| Research | The vaccine (see the cure route) |
| Minister's thanks | Meeting a request grants one capability still locked |

What there is to earn:

- **Build**: fortified wall (twice the strength), testing tent, field hospital, food distribution
  point, floodlit generator, noise trap.
- **Units**: militia, sniper team, K9 team (sniffs carriers in crowds and homes), armoured carrier,
  helicopter (flies straight, lifts people off a shelter), decoy car (a moving lure).
- **Command**: radio broadcast, night curfew, fireworks, firebreak, close a bridge, vaccinate.
- **Planning**: patrol routes, evacuation corridors (vehicle routing prefers them), contingency plans
  (an area order or a shelter siren that waits for zombies to come near), fallback lines (a
  barricade built, and paid for, only when zombies approach), sectors (named areas whose squads share
  a stance, shown as cleared or not).
- **Standing**: sealed homes, shelter roles (barracks, workshop, quarantine ward), the public tip
  line (narrows unconfirmed reports), thermal cameras, neighbourhood watch, vaccine research.

## 14. Pacing

The run is shaped so the first hour is learnable and the last day is the climax, not a wind-down.

- **The run is a week.** Day 1 is small: one reported outbreak, one nest at the first nightfall,
  police patrols already out, private traffic on the roads that thins as fear spreads. The Army
  can't be asked for anything until day 2: word of the outbreak takes time to reach them.
  The tutorial is six steps; everything else is taught by one-off **hints** (`ui/hints.ts`) the
  first time it matters (the plan bar, securing, panic, the first unlock, night, the dawn review,
  forecasts, the Army).
- **Each dawn** brings a commendation, and with it often a doctrine that unlocks something.
- **Set pieces** (`sim/setpieces.ts`) are announced hours ahead and marked on the map and in *Coming
  up*, on a schedule through the week (`SETPIECE_SCHEDULE`): survivors reach the cordon at noon on
  days 2, 4 and 6, a few of them carriers (screen them); hordes announced at dawn arrive at dusk on
  days 3 and 5, and the largest on the last night, day 7. In endless a larger horde comes every dusk. They arrive well inside the cordon, so stragglers don't count as
  breaches.
- Nests grow through the week: one more every two nights, a little bigger each night.

## 14a. Orders for units and buildings

Selecting units opens their panel on the right and replaces the bottom card with what they can do:
**Move** (the default: a click sends them), **Escort** (click a person, or the button that appears
when hovering over people: they follow that group until it reaches its shelter or home),
**Patrol** (click to place a circle, drag to size it: squads hunt inside it, cars circle its
streets; selected units show their circle; a loop of stops is still available as *Patrol route* on a
squad's panel), **Gather** (collect
every discovered find, nearest first, then return) and **Scout** (keep heading for the nearest
unexplored ground). With units selected the cursor is an arrow for Move and a shield for Escort.

Shelters have a **People** tab for **duties**. Up to 30% of the people inside can help: scavengers
search nearby buildings and come back with food and supplies (and news of finds nearby), with a
risk of not coming back, or coming back bitten, that grows with the zombies around; protectors man
the doors, softening every blow and, with ammo, firing like extra guards. On **Auto** (the default)
a building scavenges when its food would run out within about four hours and the street is quiet,
and protects when threatened. Set by hand, the player chooses how many do each.

## 15. Small screens and touch

Below 560 px tall or 900 px wide (a phone held sideways) the UI goes **compact**: the top bar keeps
only numbers, the story panel becomes a drawer with a one-line summary, the log is hidden, the
trays scroll sideways, right-hand panels fit between the top bar and the dock, and the area card sits
above the dock. Panels aren't draggable there. Side panels (inspector, Army, capabilities, briefing,
situation report) **fold to their title bar** when the player touches the map or leaves them alone
for 12 s, and the story drawer closes; a tap opens a folded panel, and a panel opens by itself
whenever it is shown again (a new selection, say). On touch: one finger pans, pinch zooms, twisting two
fingers rotates, tap selects and commands; the **Area** tool (R) replaces Shift+drag; holding a
finger on anything shows its tooltip; route and pending orders have on-screen Finish and Cancel.

## 15a. Panels

Two kinds of panel, styled apart. The **story drawer** down the left (yellow) holds the briefing,
Mission (ways to win, today's request, the Army at a glance), the Army liaison, the capabilities
tree and the log, as tabs; it folds to a strip of icons. The **selection panel** on the right (blue)
shows whatever is selected: a unit, a building, a route, a person or zombie, or an alert or find's
report. While units are selected their orders replace the dock at the bottom; the clock and speed
sit at the top centre, and every gauge (supplies, people, zombies, panic, breaches, standing) on
the right of the top bar.

## 16. Map layers and controls

A layer switcher (L, or the buttons above the camera controls) shows one lens at a time and hides the
markers the others use: **Supplies** (a ring at each building's door coloured by how well stocked it
is, routes along their roads, lorries and where each is heading; click a route to manage it),
**Threat** (known hordes, last-seen spots, outbreaks), **Vision** (watchtower, generator and
floodlight reach) and **Plans** (sectors, corridors, contingency rings, fallback lines; drawing a
plan turns it on).

Controls follow RTS and map conventions: mouse pans latch to an axis when they start nearly
straight and can be flicked; clicking a unit follows it until the camera moves; Shift+number saves a
control group and the number recalls it (twice flies there), with a strip by the dock for touch;
Shift+click queues orders; double-click or double-tap zooms in, a two-finger tap zooms out; free
rotations snap to 45° with a north-up compass (N); the cursor shows what a click would do; and the
last order can be undone for 8 s (Ctrl+Z).

The **capabilities tree** (K) lays every unlock out by depth across (basic, advanced, expert: how
many prerequisites lead to it) and kind down, with lines from
each to what it unlocks (`requires` in `sim/unlocks.ts`). A capability earned before its
prerequisites waits for them. Tiles show state (held, arriving, earnable, later) with a progress
ring and small icons for how each is earned; tapping one shows its detail. Plans in force are on
the panel's second tab.

## Backlog

Day/night (faster zombies at night, curfews); escorting civilians; rationing policy (half rations:
less consumption, more panic); medical research toward a cure as a long-term win condition; sharing
a daily result as text; meta-progression unlocks from daily scores.
