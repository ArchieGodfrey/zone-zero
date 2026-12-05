# Zone Zero: containment

The game is Plague Inc: The Cure on your own town. An infection is loose in a real city. You
run the response: slow the spread, keep people's trust, and find a cure before the city falls.

Earlier designs (a district-by-district city builder, then tower defence) are in git history.

## The loop

One continuous clock, with pause, 1×, 2× and 4×. You pause to think; everything else is live.

1. **The infection spreads in three stages.**
   - **Hidden:** the infected carry it unseen and pass it to the people they live with, and more
     weakly to the districts next door.
   - **Sick:** after a while they fall sick. Their symptoms show: they are **unwell** (amber),
     not yet confirmed, and more contagious. A test confirms them. People bitten in plain sight,
     and the first reported cases, are **known** (green) from the start and keep away from others.
     Each sick person has their own clock: when they fell sick, and when they will turn.
   - **Turned:** when their time comes they break out as zombies and bite whoever is with them.

   The run opens with a few people sick in one district, reported, and a short grace period
   before anyone can turn: time to set up.
   - **Hordes:** the dead go for the nearest occupied buildings and follow one another, so hordes
     form. A break-in bites most of the people inside, some of whom turn on the spot.
   - **The virus mutates** as it spreads, picking up traits that make some part of the outbreak
     worse.
2. **The city goes about its day, in a plain visual language.**
   - **On foot:** people walk only within their own district, from home to home: white when
     healthy, green when sick. A curfew keeps most of them in.
   - **By car:** cars drive between neighbouring districts. A quarantine stops them; a curfew
     thins them.
   - **By bus and train, from outside:** every minute or so a train comes in along the real
     railway to a real station (out of a tunnel mouth where the track goes underground), or
     passengers come up out of an underground station. Cities with too few stations get buses in
     along the main roads from the edge of the map. Some passengers carry the infection without
     knowing, more as time goes on and as the virus spreads more easily. They go to the homes
     near the stop. A quarantined stop sends them on to the nearest open one; with every stop
     quarantined, they are turned away.
   - Vehicles are small voxel models; zoomed out they become blocks (squares for cars, bars for
     buses and trains). A vehicle with someone visibly sick aboard carries a green marker.
   - Homes with sick people in them are tinted amber (unwell) or green (known).
3. **You respond, district by district.** Click a district's sign or any building in it. Its
   panel shows the sick, the turned, the tested infection and trust, with two tabs:
   - **Standing measures** run until lifted and cost authority while they run:

     | Measure    | Effect                                              | Trust                |
     |------------|-----------------------------------------------------|----------------------|
     | Testing    | A test centre and booths on the roads out           | falls slowly         |
     | Curfew     | Halves contact inside the district                  | falls while it runs  |
     | Quarantine | Everyone home, then borders sealed                  | falls fast           |

     - **Testing you can watch.** It turns a school, community centre or shop near the middle of
       the district (or failing those its largest home) into a test centre, and puts booths on the
       roads out. People come to the centre on foot, or by car from further away: more by day,
       fewer under curfew or with little trust. Known cases, the unwell and people living with a
       known case come most. Whoever tests positive is isolated, found (samples for the labs),
       and a green ring marks their home; results come in grouped alerts. Booths check passing
       cars and halve the spread over that border.
     - **Quarantine takes hold.** Ordering it sends everyone home: the district shows
       *Quarantining…* and the border stays open until they are in (at most 20 seconds).
     - Each harsh measure shows how fast it drains trust and how long until trust is gone, or
       until a quarantine starts to leak.

   - **Act now** has one-off actions:
     - **Response team**, sent on foot (20), by car (45) or by helicopter (90): you pay for speed.
       Its route is drawn. It hunts the dead in the district.
     - **Evacuate:** the healthy go to shelters elsewhere. The sick stay; untested, hidden
       infection goes with them.
     - **Fortify:** boards up every occupied home in the district.
     - **Strike:** hits the biggest horde in the district after a short warning. People in the
       blast die too.

   - **Quarantine leaks when trust runs out.** Below 40% trust, a carload breaks out every 20
     seconds or so, taking whoever is in it (infection included) to a neighbouring district. The
     panel says so, and says when testing has come back clean and the quarantine is safe to lift.

   Empty ground deselects everything. Selected squads can be moved with right-click. Each
   district under attack raises one alert a minute, with **Send a team by car**.
4. **Trust decides how well measures work.** A measure's effect scales with the district's
   trust. Harsh measures and the turned wear it down; quiet time builds it back.
5. **Sick homes have their own card.** Clicking a home with sick people in it opens it (a healthy
   home still selects its district). It shows how many are sick and for how long, and once the
   labs have studied enough samples, how long until the first of them turns. Two actions:
   - **Send a scientist (10):** walks from the nearest hospital (or the command post), takes
     samples from the sick and walks them back for the labs. The dead can catch them.
   - **Terminate (30):** a squad drives there and clears the house. Everyone inside dies, sick or
     not, and trust in the district falls hard.
6. **Research the cure at a hospital.** Hospitals have markers on the map, and clicking one opens
   its own panel. **Open a lab** there. Labs study **samples**: mainly those scientists bring
   back, plus the cases testing isolates and the dead your squads put down. A lab stops while its
   district is out of control. You can fund it, and board up its doors. Studying enough samples
   also tells you when the sick will turn. At 100% the cure rolls out to the worst-hit districts
   first.

**What it teaches.** One-off hint cards, each shown when its moment first comes, teach the play
the game rewards: quarantine and test a district with cases; lift the quarantine once testing
comes back clean, before trust runs out; test the districts where people come in from outside;
send scientists to sick homes for samples.

**How it looks.** The city fades into haze at the map's edge. Zoomed out, everyone is a counter
on the map: white dots for people, larger pulsing amber dots for the unwell and green for known
cases, red dots for the dead, blue darts for squads. A red haze
spreads over the ground wherever the dead gather. Up close they become figures: the dead hunched
and lurching, the sick slumped, squads in a wedge behind a flag; teams sent by car or helicopter
ride in their vehicle until they arrive. Up close, the district signs give way to the card of the
district in the middle of the view.

**Later, optional: second waves.** A mode, off by default, for later in a run: once the cure has
reached some districts, the virus comes back in a new strain through the stations, so testing at
the edges stays worth paying for. Not built yet.

**Win:** the cure finishes rolling out. **Lose:** infected, turned and dead pass 60% of the
city, or average trust falls below 10% and order collapses. **Score:** people saved.

## Architecture

Code is split into a small core and self-contained features. Each feature owns its state, its
config, its tick and its actions, and has its own panel in the UI and its own tests, so one system
can change without touching the others.

```
src/
  main.ts                  bootstraps the map, the game, the renderer and the UI
  map/                     OpenStreetMap loading, grid, geometry
  game/
    sim.ts                 the composition root: features in tick order, the Action type, apply()
    core/                  machinery with no game rules
      world.ts             the state container: map, grid, clock, rng, events, one slot per feature
      feature.ts           the Feature interface: init(w), tick(w, dt)
      clock.ts events.ts rng.ts spatial.ts flowfield.ts pathfind.ts movement.ts places.ts types.ts
    features/<name>/       city, infection, virus, zombies, squads, scientists, transport,
                           testing, measures, cure, campaign
      types.ts             the feature's state and entities
      config.ts            every tunable it uses
      queries.ts           read-only questions other features and the UI may ask
      api.ts               (some) functions other features may call to act on it
      feature.ts           the Feature itself, and its actions
  render/                  three.js: camera, ground and district wash, buildings, figures, trees
  ui/
    shell/                 top bar, controls, selection, toasts, hints, overlays
    features/              one panel per feature: district, hospital, home, squads, district signs
test/
  features/*.test.ts       one test file per feature, plus the core
scripts/simulate.ts        a headless run for balancing
```

Rules that keep it iterable:

- **Features meet only through world state, `queries.ts` and `api.ts`.** No feature reaches into
  another's `feature.ts` internals.
- **All tunables live in the feature's `config.ts`.** There are no magic numbers in logic.
- **Sim code never touches the DOM**; UI code never changes state except through `sim.apply`.
- **Every feature has its own tests.**

To add a system: create `features/<name>/` with `types.ts`, `config.ts` and `feature.ts`. Give
`World` a slot for its state, add it to `FEATURES` in `sim.ts`, add any actions to `Action`, add a
panel in `ui/features/`, and add `test/features/<name>.test.ts`.

## Status

Built: the core and all nine features, the district, hospital and home panels, signs, top bar,
controls, hints and overlays. With nobody acting, York is lost in about 13 minutes. A scripted
player that quarantines and tests, lifts before trust runs out and tests the station districts
wins York in about 30 minutes with 3–6% lost, acting every 10 or 60 seconds. Still to do: a balance pass from
playtesting, second waves, and a mobile layout.
