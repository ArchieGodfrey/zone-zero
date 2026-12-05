# Zone Zero: the city plan

The game goes back to the government framing: you run the city's response to an outbreak. This plan
tightens it into a city builder with tower defence, expansion and upgrades. Each loop feeds another,
and each decision has one currency. Inspirations: Plague Inc (an enemy with a visible strategy, and
compliance), Civilization V (territory, yields, policy trees, city-states, victory types) and Bloons
TD (telegraphed waves, lanes, three-path upgrades, enemy properties that need specific answers).

The starting point is the government version (763eea5), plus what proved itself in the settlement
experiment: road-wide flow bands, landmark facilities, abandoned-vehicle finds, the explored gauge,
panic only from what is seen, and quieter homes.

## The rhythm

Every day has the same shape, so each loop has a phase:

| Phase | Time | What happens |
|---|---|---|
| Day | 06:00–18:00 | Build and expand: annex wards, work the economy, place and upgrade defences |
| Dusk | 18:00 | Tonight's wave is forecast: size, side, traits, and its likely route, drawn on the map |
| Night | 21:00–05:00 | The wave arrives along the streets; defences, squads and plans play out |
| Dawn | 06:00 | A short report (no pause), Authority paid out, upkeep charged, today's brief set |

## The loops

### 1. Defence (night)

- **Waves.** A wave every night, from the side the dusk forecast named, growing through the week.
  The set-piece hordes become the big nights.
- **Lanes.** At dusk the likely route of tonight's wave, from its edge to the ward it is heading
  for, is drawn on the map. Barricades change it: block a street and the line redraws.
- **Three-path upgrades.** Gun nests and watchtowers each have three paths of four tiers. One path
  can go to tier 4, a second to tier 2, the third stays empty.
  - Gun nest: Rapid fire (reload) · Heavy calibre (kills brutes in one hit; at tier 3 it pierces) ·
    Floodlit (range, and sees stalkers close by).
  - Watchtower: Range (vision) · Thermal (sees stalkers; at tier 3 spots carriers in homes) · Signal
    (nearby gun nests shoot more accurately).
- **Wave traits.** Stalkers are camouflaged: only squads up close, floodlit nests or thermal
  watchtowers can see or shoot them. Brutes are armoured: two hits, or one from heavy calibre.
  Abominations (late waves) are big, slow and tough, and burst into runners when they die.
- **Upkeep and selling.** Every defence costs a little supply at dawn; unpaid defences stand idle
  until paid. Demolishing refunds 75% within a minute of building, 50% after.

### 2. Expansion (day)

- **Wards.** The map is split into wards (about 0.2 km² each, bounded by water) named after a
  street in them. Each shows its population, how many are infected (as far as you know),
  compliance and yield.
- **States.** Unclaimed → Claimed → Developed. Your home ward starts claimed. A ward can be annexed
  (Authority) when it borders one you hold, a public building in it is open, and no known outbreak is
  running in it. Developing a claimed ward (supplies) raises its yield and lets it build more.
- **Territory.** Structures can only be built in claimed wards. Claimed wards pay yields and
  Authority, and the night's wave heads for them. A claimed ward whose buildings are all overrun
  falls back to unclaimed.
- **Facilities.** Landmarks are prizes for expansion: the hospital (research), the armoury (ammo
  and sniper plans), the radio station (forecasts a day ahead and calmer orders) and the fuel depot
  (supplies and vehicles), each paying out once when first secured.

### 3. Economy

- **Three resources**: Supplies (building materials, food and fuel together), Ammo, Medicine. Plus
  Authority and Research.
- **Yields.** Each claimed ward pays supplies at dawn by population kept safe in it; developed
  wards pay half again. Public buildings still hold local stores, moved by lorries.
- **Requisition post.** A structure that earns supplies through the day but has no defence: earn
  more, or defend more tonight.

### 4. The virus (Plague Inc, reversed)

- **Evolution points** come from every bite, every home broken into and every person who turns.
  Containing outbreaks starves it.
- **A visible tree** with three branches: Spread (long incubation, more nests, carrier waves),
  Aggression (runners, pack hunters, nightborn) and Resilience (brutes, stalkers, abominations).
  At nightfall it buys the next trait in its favoured branch if it can afford it.
- **Intel.** The Virus tab shows what it has, the branch it is investing in, its next trait and
  how close it is. Research reveals the next trait sooner, so it can be countered in advance.

### 5. Order and politics

- **Authority** is the one political currency (it replaces standing). It is earned at dawn per
  ward held and per share of the population safe, for outbreaks contained and for today's brief.
  It pays for annexing wards, area orders, policies and Army powers.
- **Compliance per ward** replaces the single panic meter (the top bar shows the average). Attacks
  and orders lower it where they happen; low compliance means people ignore orders and leave.
- **Today's brief.** The Minister's request, set at dawn, is the day's main quest.
- **Councils.** The rival districts become neighbouring councils on the map's edges. Each has a
  standing request (send supplies, hold a ward, contain an outbreak by a deadline). Meeting it earns
  favour, which buys their help: a supply convoy or a loaned squad.
- **Army powers** keep their cooldowns: drone, airdrop, medics, guard, strike. They cost Authority.

### 6. Progression

- **Policy trees**, bought with Authority, replace commendations and doctrines. Each has four
  policies and a finishing bonus, and leans towards a win route:
  - Martial Law (curfews, checkpoints, tougher squads) → eradication.
  - Public Health (screening, research, field hospitals) → the cure.
  - Civil Engineering (walls, cheaper and stronger defences) → holding out.
  - Communications (compliance, forecasts, intel).
- **Milestones.** Policy tiers open at the 3rd, 6th and 9th ward held, so expansion drives
  progression. Capabilities keep their prerequisites and are not tied to days.

### 7. Winning and losing

| Route | Like | Linked to |
|---|---|---|
| Relief | Diplomatic | The relief column comes earlier with favour: from day 8 at 06:00 down to day 6 |
| Eradicate | Domination | Every known outbreak contained, no carriers, the virus starved (from day 4) |
| Cure | Science | Research at the hospital races the virus's tree |

You lose when fewer than a quarter of the people are safe, or when every ward you held has fallen.
Breaches no longer lose the run.

### How they feed each other

Wards yield supplies → supplies pay for defences and upgrades → defences hold the wards at night →
held wards earn Authority → Authority buys annexing, orders, policies and Army powers → policies open
the win routes and the counters to the virus → the virus evolves from your failures.

## Stages

0. **Restore** the government version, and re-apply the keepers.
1. **Rhythm**: nightly waves, dusk forecast with route, dawn report.
2. **Wards and Authority**: wards, annexing, territory, compliance per ward, Authority replacing
   standing, today's brief.
3. **Economy**: three resources, ward yields, the requisition post, facilities.
4. **Defence**: three-path upgrades, wave traits (camo, armour, abominations), upkeep, selling.
5. **The virus tree** and its tab.
6. **Policies, councils and win-route links**, the new loss rule.
7. **Polish**: hints, tutorial, docs, balance with the scripted player, deploy.

Each stage keeps the tests green and the game playable.

## Status

All stages are built. The scripted player (`scripts/harness.ts`) expands, fortifies the wave's
target, upgrades nests against the virus's traits, adopts policies and serves the councils; it wins
2 of 8 seeds (relief on day 6, brought forward by favour) and loses the rest on days 4 and 5, when
the big nights overrun shelters and the city's own infection cascades. It does not build
barricade lanes, so a human playtest should set the next round of tuning.
