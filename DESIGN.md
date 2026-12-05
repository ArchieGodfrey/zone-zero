# Zone Zero design

You run a city's response to a violent outbreak: a city builder with tower defence, expansion and
upgrades. By day you build, expand ward by ward and work the economy; at dusk the night's wave is
forecast with its route; at night it comes; at dawn your wards pay out, defences cost their upkeep
and the Minister sets the day's brief. The plan behind this shape, and the games it borrows from
(Plague Inc, Civilization V, Bloons TD), is in `docs/CITY.md`.

The design rests on one tension: **every way of protecting people exposes them to something else**,
and **every ward you take is one more to hold** when the waves come.

---

## 1. Structure of a run

The whole map is the city, under **fog**. Time runs on a **day/night clock** (2 in-game minutes per
real second, a day lasts 12 minutes at 1×), from 06:00 on day 1.

| Phase | Time | What happens |
|---|---|---|
| Day | 06:00–18:00 | Build and expand: annex wards, work the economy, place and upgrade defences |
| Dusk | 18:00 | Tonight's **wave** is forecast: size, side, traits, and its likely route drawn on the map |
| Night | 21:00–05:00 | The wave arrives; zombies are faster; new nests break out; the virus may mutate |
| Dawn | 06:00 | The night's report; wards pay; upkeep is charged; today's brief is set; no pause |

**Win**, by any of three routes (under *Ways to win* in the Mission tab):

- **Relief (diplomatic)**: survive until the relief column arrives at dawn on day 8, or sooner:
  every 60 favour earned with the neighbouring councils brings it a day earlier, never before day 6
  (and Civil Engineering's finisher one day more).
- **Eradicate (domination)**: no zombies and no carriers anywhere, from day 4 (day 3 with Martial
  Law complete).
- **Cure (science)**: research at a secured hospital, held back by samples (12, or 8 with Public
  Health complete); release it when ready.

**Lose** when fewer than a quarter of the people are still safe, or when every ward you held has
fallen. Breaches no longer lose the run. After a win, **Keep going (endless)**.

## 1.1 Waves and lanes

A wave comes every night (12, 18, 40, 28, 65, 45, 100 for days 1–7; nights 3, 5 and 7 are big
nights), from a side named at dusk. Its route is the cheapest walk from where it arrives to the
nearest occupied public building in your territory (or the command post), and barricades only
where there is no way round; it is drawn on the map as marching dashes and redrawn when barricades
change. The wave's zombies walk that route, turning aside only for prey in reach or a door to
break, then hunt like any other. With the radio station held, or the Early Warning policy, the
forecast comes at dawn instead of dusk. Survivor convoys still arrive at noon on days 2, 4 and 6.

**Traits** the wave brings come from what the virus has become (see 1d): **stalkers** are
camouflaged (only squads within 10 m, floodlit gun nests and thermal watchtowers see or shoot them),
**brutes** take two hits (one from heavy calibre), **abominations** (one per 40 in a wave once the
virus has them) are huge, slow and tough and burst into six runners when they die.

## 1.2 Wards and territory

The map is split into **wards** of about 0.2 km² (6–20 of them), grown from seeds spread as far
apart as they can be, with water as a boundary, and named after a street. Your home ward is held
from the start. A ward can be **annexed** for authority (25, plus 10 per ward already held) when it
borders one you hold, one of its public buildings is secured, and no outbreak is running in it.
**Developing** a held ward (190 supplies) makes it pay half again.

Structures and barricades can only be built in held wards. At dawn each held ward pays supplies
(20 plus a quarter per person kept safe in it) and 4 authority. A held ward falls when all its
public buildings are overrun or 60% of its homes are broken into. The Wards layer (and the map
zoomed out) shows borders, names, whether each is yours or annexable, and its compliance; click a
name for its panel.

**Compliance** is local: a bite, sighting, break-in or overrun raises fear twice over in its own
ward and only a third as much across the city, and each ward's people act on their own mood
(self-sheltering and fleeing). Orders to the public cost authority (3; half with the radio station,
half again with Radio Appeals).

## 1.3 Facilities

Four public buildings are chosen at the start as **facilities**, marked on the map once seen and
paid out once, the first time each is secured: the **city hospital** (60 medicine), the
**armoury** (300 ammo, 60 supplies, sniper plans), the **radio station** (waves forecast at dawn,
orders at half authority) and the **fuel depot** (250 supplies, a lorry and a car).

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

## 1d. The virus evolves

The virus is an opponent with a plan. It earns **evolution points** from every bite (1), every
person who turns (1), every home broken into (3) and every shelter overrun (10); containing an
outbreak takes 20 back. Its tree has three branches of three traits costing 40, 120 and 240:

| Branch | Traits |
|---|---|
| Spread | Long incubation · Nesting (one more nest a night) · Swarming (waves 30% larger) |
| Aggression | Runners · Pack hunters · Nightborn |
| Resilience | Brutes · Stalkers · Abominations |

It favours one branch (seeded) until that is done, then the cheapest left, and buys at most one
trait each nightfall if it can afford it. The **Virus** tab shows what it has, the branch it is
investing in and how close it is; the next trait is named once research reaches 10%, the city
hospital is held, or Lab Briefings is adopted.

## 1e. Exploration finds

About one find per 0.08 km² is hidden in buildings, with better rewards further from the command
post. A find is **discovered** only by scouting (a squad within 45 m, the command post, a drone or intel),
not by passing civilians. It is **collected** when a squad reaches it (right-click the building with
squads selected):

| Find | Reward |
|---|---|
| Supply cache (55%) | A bundle of one or two resources; richer further from HQ |
| Survivors (20%) | A group holed up inside: they become residents of that building, ready for your directives (+authority) |
| Intel (15%) | Reveals the largest unseen horde for 45 s |
| Equipment (10%, each once) | Floodlights (shelter upgrade), Radios (+30% vision), Vehicles (squads 40% faster, carry 50% more), Night vision (squads ignore darkness) |

## 1f. Authority, councils and the Army

**Authority** is the one political currency. It is earned from evidence and results (sightings,
kills in view, quarantines, survivors found), at dawn from the share of the city safe and the day's
brief, 4 per ward held, and from councils. It is spent on annexing wards, orders to the public,
policies and Army powers. The game starts with 40.

**Councils.** Three neighbouring councils each have a standing request: send supplies, hold a
number of wards, or contain an outbreak, with a deadline of a day and a half. Meeting one earns 20
favour and 6 authority; a lapsed one costs 5 favour. Favour buys a **supply convoy** (20 favour:
160 supplies and 60 ammo) or a **loaned squad** (30 favour: an elite squad for 5 minutes), and all
favour ever earned brings the relief column sooner.

**Army powers** cost authority and have cooldowns, from day 2: recon drone, supply drop, medical
team, National Guard, air strike. The **Politics** tab (M) holds all of this.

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
| Food runs out | +6, then +0.5 per second while starving |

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

Three resources: **supplies** (building materials, food and fuel together), **ammo** and
**medicine**, held **where they are**. Every public building has its own store, sized to its kind
and capacity when it opens (`STORES` in config: supermarkets, hardware stores, fire stations and
fuel stations hold supplies, police stations ammo, pharmacies and hospitals medicine; every shelter
also keeps a small larder). Stores run down; new supplies come from ward yields at dawn, the
**requisition post** (90 supplies to build: 0.3 supplies a second by day, no defence), finds,
airdrops, convoys and facilities.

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
| Fire station | **Fire crew**: repairs barricades within 90 m (0.5 HP/s per cell, up to 20 cells) | Supplies 0.2/s |
| Supermarket | Food store | Supplies 0.9/s |
| Hardware store | Building supplies | Supplies 1.0/s |
| Pharmacy | Can open a **dispensary** (treatment ward) as an upgrade | Medicine 0.15/s |
| School | Capacity ×1.6 | Supplies 0.15/s (canteen) |
| Community | **Calming**: speeds up panic decay | — |

Every shelter has HP (80 × walls bonus × modifiers), regenerates 0.5 HP/s when it hasn't been
attacked for 6 s, and can be upgraded:

| Upgrade | Cost | Effect |
|---|---|---|
| Walls Lv 1–3 | 60 / 120 / 200 supplies | +75% max HP per level |
| Guards Lv 1–3 | 60 / 100 / 160 supplies + 30 ammo | Shoot zombies within 22 m (1 ammo per shot) |
| Screening | 50 supplies | Turn the infected away at the door (misses 30% when panicked) |
| Dispensary (pharmacy only) | 60 supplies + 5 medicine | Treatment ward |
| Repair / reclaim | 0.5 supplies per HP / 75% of max HP | Restore HP / reopen after being overrun |

Shelters are noisy: zombies sense them from about 270 m. Infected occupants who turn inside start
an outbreak there: 30% of occupants become zombies. An overrun shelter releases half its occupants
as zombies and the rest as fleeing survivors.

---

## 7. Squads and missions

A squad (four soldiers, drawn as a formation when zoomed in) costs 80 supplies and 40 ammo. It has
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

- **Work crews** (2 at the start, 40 supplies each) walk out from the nearest **base** (the HQ or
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
| **Patrol car** | 60 supplies | 9 m/s | Drives where you send it, then **patrols** the roads within 90 m of that spot, pausing 4 s at each stop. Its two officers stop the car to shoot any zombie within 18 m (45% accuracy, one round per 1.2 s from central ammo). Scouts with a sight cone (see 1c), collects finds |
| **Squad van** | 85 supplies, plus a squad | 8 m/s | Comes with a squad aboard: right-click where to take it; the squad gets off and takes up its post there, and the van returns to base. Squads recruited while an empty van is parked at a base ride in it. Right-click a squad with an empty van selected to collect it |
| **Bus** | 110 supplies | 6.5 m/s | Right-click near homes: loads 2.5 people/s (street first, then the nearest homes within 60 m), up to 30, drives them out through the nearest checkpoint (screened) or the cordon (carriers breach), then returns until nobody is left |

A carrier on board who turns damages the bus; an overrun bus scatters its passengers.

## 8. Barricades, checkpoints and structures

- **Barricades** (3 supplies per 3 m cell): block civilians completely. Zombies bash through
  (30 HP) only when going around would cost more than about 180 m of walking. Fire crews repair them.
- **Checkpoints** (60 supplies, must be within 25 m of the cordon edge): once you have any,
  evacuees go to the **nearest checkpoint** instead of any point on the edge. There they are
  screened: symptomatic people are always caught, incubating ones 60% of the time. Anyone caught is
  quarantined, which is neither saved nor a breach. Checkpoints turn evacuation from a breach risk
  into a controlled flow, at the cost of longer walks and crowds at one spot. When the cordon moves
  out, stranded checkpoints are dismantled for half their supplies.

| Structure | Cost | Effect |
|---|---|---|
| **Watchtower** | 50 supplies | Sees 70 m all round, unaffected by night |
| **Gun nest** | 60 supplies + 20 ammo | Shoots zombies within 26 m from central ammo; the noise draws zombies a little |
| **Supply depot** | 80 supplies | A forward base for crews, new squads and supply runs |

Demolishing a structure refunds half its cost.

**Sirens** belong to buildings: any open shelter can *Sound the siren* (25 supplies). For 60 s every
zombie within about 480 m of street walks to its door, ignoring everything but prey in reach; then
it needs 120 s to recharge. Lure hordes away from people, or into a gun nest.

---

## 9. Today's brief

One a day, set at dawn: keep calm, lose no shelter, protect homes, keep the city running, or hold
the line. Meeting it gives supplies, score, 20 authority and often a capability.

## 10. Policies

Four trees, bought with authority in order (20, 35, 55, 80); a tree's second, third and fourth
policies need 3, 6 and 9 wards held (never more than 60% of the map's wards). Finishing a tree adds
its own bonus. The **Policies** tab shows them.

| Tree | Leans to | Policies | Finisher |
|---|---|---|---|
| Martial law | Eradication | Curfew powers · K9 units · Conscription (squads −30%) · Live-fire drills (+10% aim) | Iron fist: eradication from day 3 |
| Public health | The cure | Mass testing · Field medicine · Lab funding (research +50%) · Contact tracing | Cure programme: 4 fewer samples |
| Civil engineering | Holding out | Reinforced barricades · Fortified walls · Prefabrication (structures −25%) · Hardened shelters | Hold the line: upkeep halved, relief a day sooner |
| Communications | Every route | Public broadcasts (panic −25%) · Early warning · Lab briefings · Radio appeals | Open government: fear fades twice as fast |

## 10a. Defences

Click a **gun nest** or **watchtower** for its panel. Each has three upgrade paths of four tiers;
one path can go to tier 4, a second to tier 2, the third stays empty.

| Defence | Path 1 | Path 2 | Path 3 |
|---|---|---|---|
| Gun nest | Rapid fire (reload ×0.8 → ×0.33) | Heavy calibre (brutes in one hit; +10% aim; pierces at 3; +25% and 3 damage at 4) | Floodlit (+3 → +14 m range; sees stalkers; lights 40 m at 3) |
| Watchtower | Range (vision ×1.2 → ×2) | Thermal (sees stalkers; spots carriers in homes at 3) | Signal (gun nests within 40 m aim +5% → +25%) |

Every structure costs **upkeep** at dawn (gun nest 6, watchtower 4, depot 3, most others 2;
requisition posts nothing), paid from the command post, most important first; an unpaid one stands
idle (no shooting, no vision) until paid from its panel. **Selling** refunds 75% of everything put
into it within a minute of building, 50% after.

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
  zombies; panic meter with band; wards held; explored; authority; day and clock; speed.
- **Left:** the event log with the zone directive selector and today's request with live status.
- **Right:** the inspector (shelter, squad or home).
- **Bottom:** tools, plus a contextual **order bar** for the current selection.
- **Top centre:** incidents only (danger, nightfall) as one card per kind, counting up on repeats, plus The Courier for government orders (evacuation, shelter and stay-home orders, air strikes, the relief column). Each kind of incident has one icon and colour, shared by its card, its map pin (which beats when critical), its screen-edge arrow and the log. A slow red edge pulse runs while anything critical is happening. Feedback on your own orders ("not enough supplies") shows briefly above the dock; confirmations, discoveries and other press coverage go to the log. Spotted finds are pins on the map with edge arrows; hover for what's there and how to collect it.
- Detailed statistics only on the dawn report and end-of-run screens.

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
| Authority earned | Total authority ever earned: snipers 40, K9 90, thermal cameras 120, armoured carrier 150, helicopter 220 |
| Policies | Some policies unlock a capability (curfew, K9, testing tents, field hospitals, fortified walls, sealed homes) |
| Facilities | The armoury brings sniper plans |
| Equipment finds | Flares → fireworks, generators → floodlit generator, thermal cameras |
| Research | The vaccine (see the cure route) |
| Today's brief | Meeting it grants one capability still locked |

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
  The tutorial is seven steps; everything else is taught by one-off **hints** (`ui/hints.ts`) the
  first time it matters (the plan bar, securing, panic, the first unlock, tonight's wave, policies,
  night, forecasts, politics).
- **Each dawn** brings the night's report, ward pay, upkeep and a new brief.
- **Set pieces** (`sim/setpieces.ts`) are announced hours ahead and marked on the map and in *Coming
  up*, on a schedule through the week (`SETPIECE_SCHEDULE`): survivors reach the cordon at noon on
  days 2, 4 and 6, a few of them carriers (screen them); a wave every night (see 1.1), with
  big nights on days 3, 5 and 7. In endless a larger wave comes every night.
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
