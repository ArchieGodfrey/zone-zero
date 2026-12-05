# Zone Zero: containment

The game is Plague Inc: The Cure on your own town. An infection is loose in a real city. You
run the response: slow the spread, keep people's trust, and find a cure before the city falls.

Earlier designs (a district-by-district city builder, then tower defence) are in git history.

## The loop

One continuous clock, with pause, 1×, 2× and 4×. You pause to think; everything else is live.

1. **The infection spreads.** It starts with one reported case: someone has turned violent in one
   district, and the camera opens there. Behind it are hidden cases. People in each district
   infect one another at home and in the street. Infected people incubate, then turn: they break
   out of their homes as zombies.
   - **Hordes:** the dead go for the nearest occupied buildings, and follow one another to the
     same one, so hordes form. A break-in bites most of the people inside. Some turn on the spot
     and join the horde; the rest flee to a shelter or incubate. Left alone, a few become hundreds
     within minutes.
   - **The virus mutates:** the more people carry it, the sooner it picks up a trait (airborne,
     quickening, runners, hardened, drug resistance, nocturnal, frenzy), each making some part of
     the outbreak worse.

2. **You only see what you've measured.** A district shows *reported* cases: the people who have
   turned and the cases testing has found. Its true infection is hidden until you test it.
   Spread you haven't measured is the thing that catches you out.
3. **You respond, per district and across the city.** Click a district for its panel. Each measure
   costs authority, and most cost trust:

   | Measure       | Effect                                                         | Trust              |
   |---------------|----------------------------------------------------------------|--------------------|
   | Testing       | Reveals the true infection; isolates the cases it finds        | small cost         |
   | Checkpoints   | Cuts spread to and from neighbouring districts by over half    | small cost         |
   | Curfew        | Halves contact inside the district                             | falls while it runs |
   | Quarantine    | Stops spread and the dead crossing its borders                 | falls fast         |
   | Evacuate      | Moves the healthy to shelters elsewhere, hidden infection too  | one-off cost       |
   | Response team | A squad that hunts the dead in the district                    | none               |
   | Fortify       | Boards up every occupied home there (priced per home)          | none               |
   | Reassure      | Officials on the streets: trust rises                          | gains trust        |

   **City measures** (top bar), for before any reports come in:
   - **Hygiene campaign:** cuts contact everywhere.
   - **Surveillance:** estimates every district's infection every 20 seconds, without testing.

4. **You fight on the map.** A tool dock (keys 1–4), each tool paid in authority:
   - **Squad:** sends a squad from the command post to where you click. It drives there fast, its
     route drawn, then holds and shoots what comes near.
   - **Siren:** for a while, every zombie in earshot walks towards it, into your squads' fire.
   - **Strike:** after a short warning, kills everything in a small area, the people in the homes
     there too, and costs that district's trust.
   - **Barricade:** dragged across a street. The dead go round it, or batter through where there
     is no way round.

   Click a home to **evacuate** it to the nearest shelter or **board up** its door. Break-ins flash
   red on the map; each district under attack raises one alert (at most once a minute) with a
   **Send squad** button. Selected squads can be moved (right-click) or set to hunt the
   district they are in.
5. **Trust decides how well measures work.** A measure's effect scales with the district's
   trust. Harsh measures wear trust down; deaths wear it down; quiet time builds it back up. A
   district with no trust ignores your measures, and people leave it, carrying the infection.
6. **Research the cure, and earn it.** Nothing happens on its own. Every hospital has a marker
   on the map, and clicking the cure readout jumps to one. **Open a lab** there. Labs study **samples**: the cases your testing isolates and the dead your squads put
   down. A lab stops while its district is out of control or overrun, and authority can fund it
   faster. At 100% the cure rolls out to the worst-hit districts first. Treated people can no
   longer turn, and the infected recover.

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
    features/<name>/       city, infection, virus, zombies, squads, measures, abilities, cure,
                           campaign
      types.ts             the feature's state and entities
      config.ts            every tunable it uses
      queries.ts           read-only questions other features and the UI may ask
      api.ts               (some) functions other features may call to act on it
      feature.ts           the Feature itself, and its actions
  render/                  three.js: camera, ground and district wash, buildings, figures, trees
  ui/
    shell/                 top bar, controls, selection, toasts, overlays
    features/              one panel per feature: district (and building), squads, tools, labels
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

Built: the core and all seven features, the district panel, labels, top bar, controls and
overlays. With nobody acting, York is lost in about 14 minutes; the cure takes about 20 minutes
with no funding. Still to do: a short tutorial, a balance pass from playtesting, and a mobile
layout.
