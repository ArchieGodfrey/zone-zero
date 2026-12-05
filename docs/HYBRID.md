# Zone Zero: the hybrid loop

The district design grew too many systems, and following a fixed route was predictable. This
plan cuts the game back to one loop that is quick to read and has some surprise in it: tower
defence where you can see where the zombies come in, but not exactly what they will do.

## The loop

1. **Day (stopped).** Arrows at the edge of the fog show where tonight's zombies will come in,
   and how many. Spend supplies on barricades, gun nests, sirens and squads. Click a home to
   evacuate it to the nearest shelter. Press **Survive the night**.
2. **Night (real time).** The zombies come out of the fog at those points. Each heads for one of
   the occupied buildings nearest to it, so a wave splits up. Doors give way in seconds, and the
   people inside join the horde, so a slow defence snowballs. A siren pulls every zombie in
   earshot towards it. A zombie that reaches the command post costs it a life. The night ends
   when the last zombie is down.
3. **Dawn.** You earn supplies for the people still alive. The next night brings more zombies,
   from more directions.

**Win** by surviving seven nights. **Lose** when the command post runs out of lives, or when
most of your people are gone.

## What stays

- One district, under real fog all round. The command post with lives (♥).
- Homes and shelters with people in them. Shelters are tougher, but hold more people to lose.
- Four things to buy, all paid in supplies:
  - **Barricade:** drawn across a street. Zombies go round it, or break through when there is no
    way round.
  - **Gun nest:** shoots what comes near.
  - **Siren:** pulls zombies towards it.
  - **Squad:** drag it where it is needed; it fights on the spot.
- **Evacuate:** one click on a home sends its people to the nearest shelter with room.
- Undo by day (Ctrl+Z).

## What goes

Hidden from the game, with their sim updates switched off:

- exploration parties, annexing, district stores, ward compliance and falling wards
- routes, scouting and the Area tool with its four orders
- ammo and medicine; upkeep and upgrade paths
- vehicles, squad roles and unit jobs (escort, gather, patrol, scout, supply runs)
- support buildings, finds and securing buildings
- the cure, research and lab accidents
- the virus and its mutations, policies, councils and the Army
- panic and the daily brief
- the Supplies and Wards map layers

Code that is no longer reached can be deleted once the new loop proves itself.

## Stages

1. **Sim.**
   - One pool of supplies, with dawn income from the people alive.
   - Unlimited ammo for gun nests and squads.
   - Zombies pick a nearby occupied building and walk to it; break-ins take seconds; residents
     turn; sirens lure.
   - Waves come from entry points at the fog's edge, more of them each night.
   - The night ends when the zombies are all dead; win by surviving seven nights.
   - The cut systems are switched off.
2. **UI.**
   - The Build menu offers the four items.
   - The dock has Select and Build.
   - A home's panel has Evacuate.
   - Entry arrows and counts by day, with a red pulse on each wave's likely first targets.
   - A shorter mission panel, tutorial and hints.
3. **Tests, balance, docs, deploy.**

## Status

Stages 1 and 2 are built.
- **Start:** the run opens on a stopped day with one entry ring.
- **Waves:** 10, 16, 24, 32, 42, 54, then 68 zombies over seven nights, from one, then two, then
  three directions.
- **Break-ins:** homes have 4–12 HP and fall in seconds. Each break-in adds up to three zombies.
- **Lives:** the command post has 25. Only lives lose the run; people lost just mean less supplies
  at dawn (40, plus one per ten people alive).
- **Prices:** barricade 3, gun nest 60, siren 25, squad 80, all in supplies. You start with about
  200.

In a headless week on York, no defence at all loses night 1. A naive defender places gun nests and
a squad at each entry and never evacuates. It wins night 1 in seconds but loses on night 4.
Tuning needs a human playtest.
