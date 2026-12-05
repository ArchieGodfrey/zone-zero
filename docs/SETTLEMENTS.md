# Zone Zero: settlements

The game moves from a government containing an outbreak to a handful of survivors building up
settlements in a city that has already fallen. You start small, in real fog, and grow by exploring:
finding people, clearing buildings and claiming what they hold. The city is not yours to run; only
what you have claimed is.

## The loop

1. **Explore.** Squads scout into the fog. Nothing is known until someone has seen it: no building
   names, no population counts, no outbreak reports from places nobody watched.
2. **Find.** Scouting turns up survivors hiding in homes, supplies, equipment and blueprints, and
   landmarks: buildings with something special inside.
3. **Recruit.** Survivors you reach can be invited to join. They walk to your nearest settlement;
   escorting them keeps them alive on the way.
4. **Claim.** A squad clears a building from inside. Once cleared it is yours: a settlement with
   its own people, store and duties, and whatever it can teach.
5. **Hold.** Every settlement needs feeding, supplying and defending. Nights are dangerous and grow
   worse through the week, and the hordes come. More settlements means more hands, and more to hold.

## What changes

| Kept | Reworked | Removed |
|---|---|---|
| Clearing buildings, duties, local stores and lorries, routes, unit orders (move, escort, patrol, gather, scout), hidden carriers and screening, research and the cure, layers, set pieces (hordes and survivor convoys), day and night, mutations | Start (one settlement, a few survivors, one squad and crew); fog (real); people (yours vs the city's survivors); shelters (only claimed ones take people); capabilities (earned from buildings, finds and blueprints); win routes; top bar and panels; styling | The Army, standing, rival districts, Army requests, the Minister's requests, the dawn review, commendations and doctrines, the dawn bonus, area orders to the public, the cordon and breaches, the Command tray |

## Winning and losing

Three ways to win, each a different way to play:

- **Rescue (defend).** Find the radio mast, claim it, repair it and power it, then broadcast. Radio
  contact brings rare supply drops, and a rescue flight two days later. Broadcasting is loud:
  zombies come to the mast, so it must be held until the flight lands.
- **Cure (research).** Claim and staff a hospital, keep it in medicine and feed it samples from
  carriers caught and zombies put down. Release the cure when it is ready.
- **Reclaim (expand).** Hold at least 40% of the district's public buildings, with most of the map
  explored and no outbreak left running.

You lose when every settlement has fallen. After a win the run can carry on, endless.

## Stages

1. **Small start, real fog, survivors and settlements.** One starting settlement with a squad and
   crew inside; undiscovered buildings and outbreaks stay hidden; your people counted apart from the
   city's; inviting survivors from homes and the street; only claimed buildings take people; losing
   when every settlement falls.
2. **Government layer out, new win routes in.** Remove the Army and standing, the Minister's
   requests, the dawn review, commendations, area orders and the Command tray. Capabilities come
   from buildings, equipment, research and blueprints. Rescue (radio mast, supply drops), Cure and
   Reclaim as the win routes. New briefing, mission panel, hints and tutorial.
3. **Exploration and landmarks.** Landmarks (radio mast, armoury, hospital, fuel depot) with their
   own rewards; richer finds (survivor groups, blueprints, abandoned vehicles); an exploration
   gauge; a choice of map size.
4. **Restyle and flow.** Road-wide flow indicators replace the per-group arrows; a settlement look
   in place of the government one; landing page and copy; docs.

Each stage ships playable, with tests and a balance pass using the scripted player.

## Status

All four stages are built. The scripted player (`scripts/harness.ts`) now explores, invites,
clears, fortifies and works the mast, but it still loses every seed between day 3 and day 7:
nights grind its settlements down. Balance needs a human playtest before more tuning.
