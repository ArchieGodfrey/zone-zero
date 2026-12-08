# Zone Zero: containment

The game is Plague Inc: The Cure on your own town. An infection is loose in a real city. You
run the response: slow the spread, keep your authority over each district, and find a cure before the city falls.

Earlier designs (a district-by-district city builder, then tower defence) are in git history.

## The loop

One continuous clock, with pause, 1×, 2× and 4×. You pause to think; everything else is live.

1. **The infection spreads in three stages.**
   - **Hidden:** the infected carry it unseen and pass it on to the people they meet: three times
     as often the people they live with, then their neighbours, fading with distance (a third as
     often 60 m away, nobody beyond 180 m), across a district border only if neither side is cut
     off. Now and then (4%) they meet anyone in their district. So it creeps outward from where it
     starts, and a household quarantined early takes it all with them.
   - **Sick:** after a while they fall sick. Their symptoms show: they are **unwell** (green),
     not yet confirmed, and more contagious. A test confirms them. People bitten in plain sight
     are **known** (red) from the start, and the known keep away from others.
     Each sick person has their own clock: when they fell sick, and when they will turn.
   - **Turned:** when their time comes they break out as zombies and bite whoever is with them.
     At home, that wrecks the house: the rest run for a shelter (anyone who cannot reach one is
     bitten), and it is left as rubble in its own footprint, stubs of wall and heaped masonry. A
     home the dead break into is wrecked the same way.

   **The opening:** one household per district (up to eight) calls in sick with something nobody
   recognises, all green and alike. Only patient zero's has the virus (two sick, who hold on five
   to six minutes, and three hidden, the only carriers in the city at first: nobody coming in by
   bus or train carries it for the first eight minutes); the rest are unwell with something else. Only a scientist's
   samples, tested at the hospital, tell them apart.

   The run opens with the clock stopped, the whole city in view: a short briefing (how many called
   in sick, then three steps: sample the `?` homes, quarantine confirmed cases, let no carrier
   leave) is pinned over the middle of the map, and the map can be explored freely until **Begin**, at the bottom in the middle, starts it (the
   speed controls then take its place). It is 8am and the city is already up: people are out
   walking and driving from the first moment, caught partway through their trips. After that, a
   short grace period before anyone can turn gives time to set up.
   - **The street first:** the dead chase anyone out on foot within 25 m (walkers and people
     walking to be tested) before any door. Someone caught either turns where they
     fall or gets home bitten and sick.
   - **Hordes:** otherwise the dead go for the nearest occupied buildings and follow one another, so hordes
     form. A break-in bites most of the people inside, some of whom turn on the spot.
   - **The virus mutates** as it spreads, picking up traits that make some part of the outbreak
     worse.
2. **The city goes about its day, in a plain visual language.**
   - **On foot:** people walk only within their own district, from home to home: white when
     healthy, green when sick. A curfew keeps most of them in.
   - **By car:** cars drive between neighbouring districts. A quarantine stops them; a curfew
     thins them.
   - **Stations: in and out of the city.** Trains come in along the real railway to a real
     station (out of a tunnel mouth where the track goes underground), or passengers come up out of
     an underground station; cities with too few stations get buses along the main roads from the
     edge of the map. Each station runs its own timetable (a service every 70–100 s), and across the city no more
     than two services are due within any minute: a third waits its turn (holds and screening
     can still bunch them). People get
     off (healthy: nobody coming in carries it) and go to the homes near the stop, then 6–12 board
     (fewer under curfew), most from the station's district and the rest from next door. The
     confirmed are isolated and households that called in sick stay home; the visibly sick travel
     less than most. The service waits 12 s at the platform and leaves. **If anyone carrying the
     virus leaves, hidden or sick, the city is lost.**
     - Services run from the start; each station's first departure comes 90–150 s in.
     - **Every departure is a decision when it carries risk.** A service waits 20 s at the
       platform. If anyone aboard is visibly sick, or comes from a district where cases are known
       (reported, turned or found by testing), an alert names the station, how many are boarding
       and where from, with **Screen it** (and **Hold the sick** when someone is visibly sick).
       Departures from districts with nothing known leave quietly.
       - **Screen it:** a test team checks everyone aboard and finds everyone carrying it, seen or
         not: no luck involved, so the challenge is never letting a risky departure go unscreened.
         It holds the departure 15 s (5 s with Rapid tests), and the team is busy until it leaves.
       - **Hold the sick:** the visibly sick are taken off and home, confirmed, for 2% of the
         district's authority; hidden carriers stay aboard.
     - Every station has a pin on the map: its name, the countdown to its next departure, *decide*
       (pulsing) while a risky departure waits, *screening*, or how many are waiting while it is
       closed. Picking it (or the station in the Virus tab, or a station's alert) opens its card:
       the next departure, who is aboard, the decision, the districts its travellers come from
       with what is known there, and whether it runs:
       - **Open:** every departure earns 4 funds.
       - **Close:** no services, but travellers still come and **wait on the platform**, a crowd
         in which carriers pass it to the others, and they all board the first service once it
         opens. Closing costs 5% of the district's authority at once, stops it recovering, and the
         district earns 20% less while closed; below 25% authority people ignore the closure and the
         crowd boards. Closing just before a departure only moves the risk to the next one, and
         makes it bigger.
     - A quarantine closes its district's station at once, with the same 20% cut to its
       earnings; travellers stay home and anyone waiting goes home.
   - Every vehicle routes on the real streets' centre lines, keeping to the left-hand lane.
   - Vehicles are small voxel models; zoomed out they become blocks (squares for cars, bars for
     buses and trains). A vehicle with someone visibly sick aboard carries a green marker (red for a known case).
   - Homes with sick people in them are painted green (unwell) or red (known). No ordinary roof
     or wall is green, olive or bright red, so a sick home always stands out. Homes that want something from
     you carry a bubble over the roof that keeps its size on screen, so they stand out more the
     further you zoom out: a green `?` for the untested, until a scientist is sent; a red `!`
     for known cases (confirmed, or traced from a positive test), until a quarantine team or a
     squad is sent.
     Clicking the bubble opens the home. When such homes are out of view, arrows at the edge of
     the view point towards them, one per direction with a count; clicking one flies to the
     nearest home that way and opens it.
   - A vehicle's colour is the health of who is aboard and nothing else: white, green for the
     unwell, red for known cases.
3. **You respond, district by district.** Click a district's sign, any building in it, or anywhere
   on its ground: its border turns the accent yellow and the district takes a faint yellow fill
   across the land, and clicking the sign or the ground flies the camera in to centre it. Its
   card, on the right, folds away to a tab on the right edge (the district's name, with its count
   of sick) and back. The card shows
   the sick, the turned, the tested infection and authority, and its
   **standing measures**. Each takes a team or squads, costs funds (more the lower your
   authority there) and authority **once** when ordered, and cuts what the district earns while it
   runs. Nothing drains while it runs: the reasons to lift one are to free its team or squads
   for somewhere worse, or the money.

     | Measure    | Takes          | Authority at once | District earns |
     |------------|----------------|---------------|----------------|
     | Testing    | a test team    | −2%           | 10% less       |
     | Curfew     | squads         | −6%           | half           |
     | Quarantine | squads         | −10%          | 10% (and its station shut) |

     - **Income is the districts'.** Funds comes from every district: its share of the city's
       people, times your authority there, less what its measures and a closed station cut (about 150 a
       minute across a healthy city). A panicking or barricaded district earns nothing. Each sign
       shows *+N/min*, the card says how much is lost to measures, each measure's button shows
       the earnings with and without it, and the top bar shows the city's income. Funds pays
       for measures, teams and the army's unlocks.
     - **Curfews and quarantines take squads**, from the army: one for every 500 people living
       in the district (most take one or two). They drive there and patrol, fighting the dead they
       meet. Lose one, stand it down or send it elsewhere, and the measure ends. The Army tab shows
       squads ready of the army's.

     - **Test teams are few:** one for every four districts (at least two; four on a 13-district
       map), shown on the testing button. Nothing can be tested, nor a departure screened, until
       the first samples identify the virus. Testing a district takes one for as long as it runs, and
       screening a departure takes one until it leaves, so testing everywhere is not an option:
       teams follow the outbreak.
     - **Testing you can watch.** A test team turns a school, community centre or shop near the middle of
       the district (or failing those its largest home) into a test centre, and puts booths on the
       roads out. People come to the centre on foot, or by car from further away: more by day,
       fewer under curfew or with little authority. Known cases, the unwell and people living with a
       known case come most. Whoever tests positive is isolated, found (samples for the labs),
       and a green ring marks their home; results come in grouped alerts. **Their household is
       traced:** it turns red with a `!` like a confirmed case, its unwell are confirmed, it stays
       home, and it waits for you to send a quarantine team, which takes the whole household,
       hidden carriers too. Testing gives you targets; it does not act for you. Booths check
       passing cars and halve the spread over that border.
     - **Curfew** halves contact and thins who boards the trains, but shut in, households pass it
       among themselves 2.5 times as much: good against an outbreak scattered across homes, poor
       against one in a few households.
     - **Incidents.** Every minute or two under a curfew or quarantine something comes up, as an
       alert with two answers and a pulsing ring on the map: a **crowd gathering** (break it up
       for 4% authority, or let it be, and the healthy among them catch it from whoever there carries
       it) or, in a sealed quarantine, **supplies running short** (send them for 40 funds, or
       authority falls 10%). Unanswered within 25 seconds, it is let be.
     - **Quarantine takes hold.** Ordering it sends everyone home: the district shows
       *Quarantining…* and the border stays open until they are in (at most 40 seconds).
     - **Quarantine includes testing and a curfew.** Ordering it lifts both (freeing the test
       team) and they cannot be ordered alongside it: the card shows them as part of the
       quarantine. Its testers go door to door, so nobody walks to the test centre, and contact
       inside is cut as a curfew's. A curfew's squads carry over into it.
     - Each one shows what it takes, the earnings with and without it, the authority it costs and
       what it costs to start, or *On · lift*.
     - **Zoning** (an army unlock) adds a button under each: order it in every district with
       known cases at once, as far as teams, squads and funds go, or lift it everywhere.
     - A selected district shows its railway or bus routes and stops on the map.

   - **Quarantine leaks when authority runs out.** Below 40% authority, a carload breaks out every 20
     seconds or so, taking whoever is in it (infection included) to a neighbouring district. The
     panel says so, and says when testing has come back clean and the quarantine is safe to lift.

   Clicking the ground or a district's sign selects that district and flies the camera to it;
   clicking the selected district again lets it go, as does ground outside every district or a
   right-click with no squads selected. Selected squads can be moved with right-click. Each
   district under attack raises one alert a minute, with **Send a team by car**.
4. **The command menu, on the left,** runs the efforts that span the whole city. It carries the
   city's name and the day and time (there is no other clock), and three large tabs; folded
   away, it becomes a slim rail on the left edge with the tabs stacked. Speed sits on its own at
   the bottom in the middle, and the run's standing on its own at the top right. On a narrow
   screen the standing spans the top and the menu starts below it. The tabs answer to keys 1, 2, 3; a dot on a tab means something
   there wants you. Each tab has its own currency, earned by doing its job:
   - **Cure** (research, from samples): the cure bar with its milestones. At 10%, 25%, 50% and
     75% the labs make a **breakthrough** and you pick one of two, the other gone for good. The
     tab opens with two lines, **Breakthroughs** and **Scientists: N**, each opening its panel
     beside the menu; the breakthroughs panel is a tree down a line, each mark's two options side
     by side with *or* between them and what they wait on along their foot: more scientists (twice as many) or rapid diagnosis (hospital
     tests in half the time); rapid tests or contact tracing; antivirals (the sick take
     longer to turn) or sedation (turning bites fewer housemates); field labs (labs twice as
     fast) or mass production (the cure rolls out twice as fast). Labs are opened from the
     hospitals on the map, not here.
     At 10% research the labs also bring **Field protocol**: free scientists go out to new
     reports by themselves, so the opening's clicking on every `?` gives way as the game goes on.
   - **Army** (bought with funds): two lines, **Unlocks** and **Squads: N**, each opening its
     panel beside the menu, then **orders**. With no district selected the tab says *Select a
     district to enforce orders in* over a list of every district, the worst off first; picking
     one pans to it and selects it, and the tab shows the orders for it, which act on it straight
     away. *← All districts* goes back to the list and pulls the view right out. Orders not yet
     unlocked are hidden. **Station a squad** on foot, by car or by helicopter (it patrols the
     district); **evacuate**, which walks the healthy to shelters elsewhere over the next
     seconds, once only per district, stopping and locking its standing measures while it runs;
     **strike**; and **fortify**, the last resort. Fortify barricades the district's whole edge for
     good: nothing crosses it again, living or dead, by foot, car, bus or train, and the infection
     stops spreading across it. Whoever is still inside is left to the dead: a break-in there
     has nowhere to flee but the district's own shelters. Authority falls with every person shut
     in, up to 75% at once, never recovers there while the barricades stand, and every other
     district loses almost a third as much. Its button shows the cost, the number trapped and the
     authority it will take. Funds buys
     **unlocks**, shown as a tree like the breakthroughs with the price along each foot, in three
     tiers (take any or all) where taking anything in one opens the next: escorts (every
     scientist goes out with an armed guard that shoots the dead near them and gets them out of
     a break-in alive), body armour, another squad (can be taken again) or **standing orders**
     (known households are taken into quarantine without being asked, while a squad is ready);
     rapid response, helicopters or **zoning**; marksmen or air strikes. Standing orders and
     zoning take over the routine work as the game goes on, so district-wide decisions are not
     all there at the start.
     **The army is finite.** It starts with four squads and gains one for each tier reached (and
     one for each Another squad). Response teams, quarantine teams and terminate squads all come
     from it; one standing down comes back, but one overrun (or turned in a quarantine car) is
     lost for good. The Army tab's **Squads: N** (with how many are ready, in the field and lost) opens a list
     beside the menu: every squad in the field, what it is doing (clicking anywhere on one
     selects it, flies there and picks out the road it is taking), and its behaviour: **hunt**
     the dead across its district, **hold** where it stands, or **stand down** back to the
     command post, freeing its place; then how many are ready. The Cure tab's **Scientists: N**
     does the same for scientists: where each is going and how far through sampling, then how
     many are ready at each hospital. Clicking one selects them and draws their whole round:
     the road they are on, the homes still to call at, and the drive back, fainter. Clicking a
     hospital draws the rounds of every scientist out from it.
     Opening a home shows the way any scientist or team coming to it is taking. Clicking one of
     the dead on the map selects its district and opens this tab.
   - **Virus**: its mutations and what each does, progress to the next, and the ways in from
     outside: picking one draws its route and rings any bus or train on it, with the way it has
     left to go.

   **One alert at a time.** Alerts show one at a time at the top of the screen, with a count of
   those waiting and a button to skip to the next; danger goes ahead of anything less pressing.
   Waiting alerts of the same kind that ask nothing of you (no button) fold into one digest: a
   count and the latest three. Alerts with an action (send a team, hold a departure) always
   stand alone.
   **Alerts are for what the world does to you.** The results of your own actions (measures
   ordered, labs opened, teams and scientists sent, strikes, unlocks) show where you acted and go
   to the log only; so do refusals, which the disabled button already explains. Every alert takes
   you to where it happened, or to the tab it concerns, when clicked.
   **Noise draws the dead.** A squad firing, a strike landing and a siren each make a noise for
   a while: the dead within earshot leave the doors they were after and go to it (only someone
   on the street, close and in sight, comes first). Across a quarantined or barricaded border they
   can only press against their own side, so a siren outside a fortified district pulls the dead
   inside to its edge, away from the people still shut in with them. On the map a noise is violet
   sound waves spreading out to a circle that marks how far it carries, fading as it dies away;
   an armed siren shows its reach under the cursor.
5. **Authority decides how well measures work.** A measure's effect scales with the district's
   authority, and so does what the district earns. Ordering measures, the turned, terminations,
   strikes and incidents wear it down; quiet time, with no curfew, quarantine or closed station,
   builds it back.
6. **Sick homes have their own card**, pinned over the home on the map, so the district card can
   stay open beside it. Clicking a home with sick people in it (or its bubble) opens it; a
   healthy home selects its district and flies there. It shows how many are sick and for how long, and once the
   labs have studied enough samples, how long until the first of them turns. What it offers
   follows the case:
   - While a home is open, anyone on the way to it shows their route: a scientist's ambulance, a
     squad's drive. An action already taken shows as a button held down.
   - **Scientists are few.** The city has one for every two districts (at least one), shared out
     between the hospitals, biggest first; the More scientists breakthrough doubles them. Sending
     one costs no funds, but they are out of hand from when they leave until they are back
     with the samples; a scientist caught in a break-in, or at a hospital when it is overrun, is
     lost for good. The home card shows how many are free, the hospital card how many are based
     there.
   - **Send a scientist (one, while free):** drives from the nearest hospital with one free (or the command post) in an
     ambulance — white with a red stripe, a roof cross and a light bar, driving twice as fast as
     other cars — always, even next door, and across open ground where no road reaches. They go
     inside to take samples while the ambulance waits at the door, with a bar over the house
     filling as they work, then drive the samples back to the hospital. Safe in the ambulance and
     indoors, unless the dead break into the home while they are there. Offered only before a case
     is confirmed.
   - **Testing at the hospital:** each home's samples are tested there, one home at a time (10 s
     each), with a bar per home stacked over the hospital. Positive: the sick there are confirmed
     and the home turns red; the samples go to the labs. Hidden carriers stay hidden until they
     fall sick. Negative: it was something else, and the home is all clear. Until the result, the
     home shows **Samples taken** and cannot be sent another scientist.
   - **Add a stop (free):** offered instead when a scientist already out has calls in the same
     district: they call here too. More samples per trip, but back at the hospital later.
   - **Quarantine (20), once confirmed, and the right call:** a team drives there with blue lights
     at ambulance speed, takes the whole household (the sick, anyone carrying it unseen, and the
     well), and drives them to the nearest hospital: the sick and the carriers are held there, the
     well wait on its other wards. Carriers caught this way are reported (*Caught early*). Authority in the district −4%. If a patient's time runs out on the way, they turn in
     the car and everyone aboard, the team of three included, turns with them. Each patient admitted gives the labs samples.
     The more a hospital holds, the likelier an outbreak there, with the square of the patients
     held (about 1% a minute for two, 6% for four, 30% for ten; the hospital card shows it). An
     outbreak turns them all at the door and bites some of those sheltering inside. Patients in a
     cured district recover.
   - **Or terminate (30), once confirmed:** a squad drives there and clears the house. Everyone
     inside dies, sick or not, and authority in the district falls 25%.
7. **Research the cure at a hospital.** When the first samples come in, the camera flies right
   out over the whole city, the cure readout appears on the top bar with a note under it saying the
   virus is identified, and testing opens up. Every hospital is painted a vivid red and carries
   a red badge with a white cross from the start; with the first samples the badges grow into
   large markers, and once you have picked one (or opened a lab), the hospitals without a lab
   shrink back to the badge. Clicking a hospital (or its badge) opens a small card pinned over
   it asking whether to **open a lab** there, with the price ($60, each one after $40 more), and
   more labs are how research goes faster. With a lab, the card shows its status. Either way
   the card links through to the cure's progress. Labs study
   **samples**: mainly those scientists bring back, plus the cases testing isolates and the dead
   your squads put down. A lab stops while its district is out of control. Studying enough samples
   also tells you when the sick will turn. At 100% the cure rolls out to the worst-hit districts
   first.

**Costs** show as chips on each button rather than sentences: funds in green (*−$15*, or
*−$12/min* for what a measure stops a district earning), a flask for scientists, a shield for
squads and a test tube for test teams with how many it takes (red when not enough are free), and
a flag in amber for the authority it takes at once. On a wide button they stack down its right
edge. Funds read *$* everywhere: the top bar, signs and earnings. Something you cannot afford
keeps its price bright while the rest of the button dims: the funds chip turns solid red with
*Need $N more* under it.

**Squads** are given four orders, on their card in the Squads list or on the panel when picked
on the map: **Direct** (click a spot: they leave any car or helicopter where it stands and walk
there, then patrol from there), **Patrol** (back to their vehicle if they left it, then round
the district in it, going for the dead when they come), **Siren** (out of the vehicle, sounding
a siren where they stand so the dead come to their guns; it replaces the old siren order), and
**Go to HQ** (back to the command post, safe, to be sent elsewhere). A helicopter flies at 60 m,
clear of the rooftops, its rotor turning and a searchlight below it.

**Bus stops** stand as voxel shelters with their sign, and a railway or underground stop with
no building of its own on the map gets a small voxel station; the rings are gone. Each stands
beside the nearest road (or track), lined up with it, open side facing it.

**Health:** a unit that has taken damage shows a small bar under it on the map (green, amber
under 60%, red under 30%); at full health there is none. The squad selection row carries only
the four orders.

**The home card** closes once something is ordered for the home. Clicking any home with
something to act on (sick, unwell or traced) opens its card, as its bubble does.

**The folded menu** shows free of all beside Cure (scientists) and Army (squads).

**Departures** sit over the district card down the right, folded to the width of the next
departure: folded, the next departure and how
many want a decision; opened, every station's next departure soonest first, flagged *Sick
aboard*, *Decide*, *Screening* or *Closure ignored*. Picking one opens its station. Station
pins follow the map exactly, and zoomed right out show only their badge.

**Recentre** appears in the bottom right once the view is turned or tilted, and brings it back
to north up at the starting tilt.

A home with a job waiting for it in the queue loses its `?` or `!`: it has been asked for.

The edge fog has drifts in it: the line where the city fades wanders in and out, and the haze
is thicker in places, settling to plain sky at the very edge.

**Funds and authority.** Funds are what you spend, once, on everything: measures, teams,
supplies, labs and the army's unlocks; they come from the districts' earnings. Authority is each
district's standing with its people, the one bar per district: it wears down, and when it runs
out the district panics. In code, funds are `measures.funds` and a district's authority is its
`trust`.

**Cards on the map** (home, hospital, station) open with the view moved so the card and the place it points at sit in the middle of the open map, between the side panels, the top bar and the speed controls. They sit over the speed controls, stay below the top bar, and on a small screen their contents scroll, by touch too. On a phone (760 px or narrower) there is room for one card at a time: opening a home, hospital or station card folds the district card to its tab, and opening the tab puts the other card away. The unit list lies over the menu there instead of beside it.

**District signs** show how much they can for the room their district has on screen, so zoomed
out the map stays readable:
  - **Full sign:** the name, what is known there, and its authority as a bar along the foot (green
    from 50%, amber from 30%, red below) with *Authority N%* and what the district earns a minute
    written across it. The one under the mouse shows it once big enough, a chip before that; others
    with something going on (cases, a measure, a test, authority under 50%) once the district is
    200 px across on screen.
  - **Name chip:** the name, edged amber for cases, red for sealed or green for cured, over a thin
    authority line. Districts with something going on, smaller than that; quiet ones once they
    are 110 px across.
  - **Nothing**, for a quiet district smaller than that, or any district under 80 px across unless
    it is sealed: on a phone zoomed right out, the bubbles say more.
  - Where signs overlap, the less pressing gives way: hovered, sealed, cases, then the lowest
    authority first.
  - The **selected** district shows no sign: its card on the right says it all.
  Authority is district by district: there is no citywide figure.

**The queue.** When a scientist or squads are wanted and none is free, the button gives way to
two: **Queue**, for the next one free, first in first out; and **Prioritise**, which sends it now,
re-routing the unit busy longest. A re-routed scientist finishes the home in hand and their calls
left go back to the front of the queue. Squads are taken standing down first, then hunting or
holding; never a patrol, nor one with a household or on its way to one. Every job that takes a
squad queues the same way (quarantine team, terminate, a team ordered from the Army tab or an
alert, and curfews and quarantines, which wait for all the squads they need). Jobs are paid for
when sent; one that cannot be paid for then raises one alert and waits while later jobs go.
Jobs that no longer need doing (the home broken into, a team already there) drop out with a note.
The queue shows under each unit list (*Waiting*), with Prioritise, To front and Cancel, and the
Scientists and Squads counts say how many are queued; the home and district cards show a job's
place in line.

**Authority running out.** Starting a standing measure costs more the lower your authority there:
testing up to 30 funds, a curfew 50, a quarantine 70, scaled by the distrust. At 5% authority an
alert warns; at none, people **panic**: carloads flee into the districts around every 2.5 s,
carrying whatever they have, past any border but barricades. Only **fortifying** the district
holds them; the panic passes once authority is back above 10%.

**At the start** the left menu is folded away, so the city is in view.

**The top bar** shows *lost* (the turned and dead, which never comes back down) once anyone is,
with a note under it the first time, as for the first samples and mutations; funds and income, mutations, and the cure once the
virus is identified; squads and test teams are on the Army tab and the measure buttons.

**The district card** (right) has only a fold button (−); clicking the district again, or
empty ground, lets it go. It and the household card read at a glance: a line under the title,
then the figures as tiles (sick, unwell, turned; on a household, living there and when the
first turns), then the authority bar with what the district earns. Curfew is the first of its
measures. On a phone, the district card folds to its tab while the menu is open.

**A mutation** is called out just under the mutations readout in the top bar (its name and what it does) for nine seconds, not as an alert; clicking it, or the readout, opens the Virus tab. The picked district's sign is outlined in
the accent yellow.

**The map.** Every map has at least one hospital (where none is mapped, the largest public
building that is not a police station becomes a field hospital) and at least one station: real
stations where the map has them, those out in the haze serving the nearest district, and a bus
route in from the edge only where there are none. The outer edge of the map, 120 m deep (less on small maps), is haze: its buildings
are drawn but stand empty, belong to no district and take no part in anything. The fog fades
in over 220 m from the edge, gently at first, with the corners rounded off. There is one district
for every 0.35 km² of map, six to eight of them. Districts are
grown from seeds settled into the middle of their areas, then evened out so each holds about the
same land (within a few percent); any still under half the average is folded into a neighbour.

**How it looks.** The city fades into haze at the map's edge. Zoomed out, everyone is a counter
on the map: white dots for people, larger pulsing green dots for the unwell and red for known
cases, red dots for the dead, blue darts for squads. A red haze
spreads over the ground wherever the dead gather. Up close they become figures: the dead hunched
and lurching, the sick slumped, squads in a wedge; teams sent by car or helicopter
ride in their vehicle until they arrive. Up close, the district signs give way to the card of the
district in the middle of the view.

**Later, optional: second waves.** A mode, off by default, for later in a run: once the cure has
reached some districts, the virus comes back in a new strain through the stations, so testing at
the edges stays worth paying for. Not built yet.

**Win:** the cure finishes rolling out. **Lose:** the turned and dead pass 35% of the city
(the infected still count as living: they can be saved), or anyone carrying the virus leaves it. **Score:** people saved.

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
    features/<name>/       city, noise, infection, virus, zombies, squads, wards, scientists,
                           transport, testing, measures, cure, campaign
      types.ts             the feature's state and entities
      config.ts            every tunable it uses
      queries.ts           read-only questions other features and the UI may ask
      api.ts               (some) functions other features may call to act on it
      feature.ts           the Feature itself, and its actions
  render/                  three.js: camera, ground and district wash, buildings, figures, trees
  ui/
    shell/                 top bar, controls, selection, toasts, edge pointers, overlays
    features/              district card, command menu (cure, army, virus), home card, squads, signs
test/
  features/*.test.ts       one test file per feature, plus the core
scripts/simulate.ts        a headless run for balancing
scripts/bench.ts           `npm run bench`: sim cost per game second, worst tick, time by feature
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

Built: the core and all twelve features, the district panel, the hospital and home cards, signs,
controls and overlays. With nobody acting, York is lost in about 13 minutes. A scripted
player that quarantines and tests, lifts before authority runs out and tests the station districts
wins York in about 30 minutes with 3–6% lost, acting every 10 or 60 seconds. Still to do: a balance pass from
playtesting, second waves, and a fuller mobile layout.

### Round 49 additions

- **Health and rest.** Scientists have health (10): a break-in on one hurts them (half with an
  escort) and they flee back to the hospital; a second before they heal kills them. Back hurt,
  they rest at the hospital (4 s a point) before going out again. Squads back at HQ hurt rest
  there (3 s a point) before they can be sent. Health bars show under both on the map.
- **Lenses.** While the menu is open, its tab tints the map: the city dims and Cure shows every
  scientist's rounds (hospitals stand out), Army rings every squad and HQ, Virus rings every
  known and suspected case and every one of the dead.
- **Signs** show the name coloured by authority (plain, amber under 50%, red under 30%) and what
  is known as icons with counts: a padlock when quarantined, `!` sick, `?` unwell, a skull for
  the turned, a test tube with the tested share. No authority bar; no "Station" (stations have
  their own pins). Station pins expand to name and time only for the selected district or up
  close. The close zoom (figures, the card following the view) starts a little further out.
- **Squads:** Direct goes as they are, in their vehicle or on foot; Patrol… arms a district pick
  (the map's borders light up and the Army tab lists every district to pick from); right-click
  or a tap elsewhere lets go of picked squads. On foot is gone from the Army's teams (car is the
  cheapest; helicopter $110); Rapid response makes cars twice as quick.
- **Strike** shows a countdown on its drop zone; one at a time per district.
- **Fortify** takes time: the barricade goes up from the middle of each border stretch outwards,
  a length on every stretch at once, and people can still get out until it closes. Taller,
  thicker barricades.
- **Evacuate**, once ordered, and a pending strike are plain disabled buttons.
- **Zoning** shows the group price, each district at 75% of its own, with the full price struck
  through.
- **Hospitals overrun** are destroyed: their lab is lost, their marker greys out.
- **First lab:** until one is opened, the note under the cure readout stays (*Open a lab*),
  coming back 20 s after it is put away; it and the Cure tab's *Open a lab* take you to the
  nearest hospital's card.
- **Stations:** closing one settles the departure waiting there. The boarding alert offers
  *Screen it* only while a test team is free. Underground stops show a stair entrance at the
  roadside, and every stop model is nudged clear of road.
- The Virus tab no longer lists the ways in and out (the timetable does).
