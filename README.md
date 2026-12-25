# Aether — Sci-Fi Galaxy Map & History Generator

**Live Website:** [https://milec.github.io/Sci-fi-map-generator/](https://milec.github.io/Sci-fi-map-generator/)

An Azgaar-inspired interactive 3D sci-fi galaxy map generator, grand-strategy history simulator, and worldbuilding editor built with **Vite + React + TypeScript**.

> **Want to see how all simulation, economy, fleet, and diplomacy systems feed into each other?** See the full **[Features & Systems Feedback Map](FEATURES_MAP.md)** for detailed causal diagrams and the system-to-system dependency matrix.

**At a glance**
- Grow a galaxy from gravity, then simulate billions of years of life and up to 10,000 years of empires, officials, factions, wars, faiths, and crises.
- Watch its history as a narrated **story**, or read it in the **codex** and the **Chronicle**.
- Zoom from the whole galaxy to a star system, and down to the cities on a planet's surface. Every world has its own wonders, disasters, local powers, and reputation, and some live for a single task: forge worlds, agri-worlds, fortress worlds, and more.
- **Change history** in any year and compare what follows with the original.
- Run a campaign with the **game master tools**: adventures, encounter tables, characters, and a party tracker.
- Change anything in the **editor**, restyle the map, and export or share it.

---

## Key Features

### Astrophysics, Hierarchy & Hyperlanes
- **Gravitational Vector Galaxy Formation (`src/sim/gravity.ts`)**
  - Simulates 3D proto-star orbits under a central supermassive black hole (with luminous core clearance), dark matter halo potential, density-wave spiral/bar/ring perturbations, and local particle-mesh self-gravity clumping.
  - Supports **Grand Spiral**, **Barred Spiral**, **Resonant Ring**, **Elliptical Halo**, and **Colliding Galaxies** presets, plus a **Replay Gravity Formation** animation and **Gravity Vector Field** overlay.
- **More Shapes & Smaller Maps (`src/sim/reshape.ts`, `src/sim/beyond.ts`)**
  - **Satellite Galaxies**, **Twin Cores**, **Tidal Tail**, **Irregular**, and **Shattered Islands**, each with its own frontiers and chokepoints, or **Draw Your Own** outline and let stars fill it.
  - **Scope** maps a whole galaxy, one quadrant, or one sector. Smaller maps have lanes that lead off the edge to trade leagues, old empires, war zones, and frontiers, which send trade, technology, refugees, and raiders.
- **Watertight 5-Tier Galactic Hierarchy (`src/sim/hierarchy.ts`)**
  - **Galaxy → 4 Quadrants → Super Sectors → Sectors → Sub-Sectors → Star Systems** via Sutherland–Hodgman half-plane clipping and spatial clustering.
  - Zoom-adaptive Level of Detail (LOD) borders/labels and a collapsible **5-Tier Galactic Atlas** tree.
- **Focus (`src/sim/focus.ts`, `src/components/FocusBar.tsx`)**: turns any quadrant, sector, or sub-sector into a map of its own. The views, nations, Chronicle, tables, story, and image exports then cover only that region.
- **Stellaris-Style Systems & Editable Hyperlane Density (`src/sim/systems.ts`)**
  - Scientifically classifies habitable worlds (`Continental`, `Ocean`, `Desert`, `Arctic`, `Gaia`, `Relic`, `Tomb`, `Ecumenopolis`, etc.) and deposit-bearing uninhabitable worlds (`GasGiant`, `IceGiant`, `Molten`, `Barren`, `Shattered`, etc.) with natural moons.
  - **Hyperlane Density** slider (`0%` pure MST chokepoints → `100%` dense open web) guarantees 100% galaxy-wide connectivity. Every generator control includes an inline **`(i)` info button** explaining its effect.

### Civilizations, 6×3 Governments, Diplomacy & Unions
- **Procedural History Simulation (`src/sim/history.ts`)**
  - **Deep Time (`src/sim/deepTime.ts`)**: life takes billions of years to appear and grow complex, sapience arrives hundreds of thousands of years ago, and a vanished precursor species explains why so many peoples woke at once. **Year 0 is the first starflight**; everything earlier is dated before it.
  - From Year 0, simulates expansion, wars, sieges, megastructures, **Ecumenopolis** conversions, schisms, and fallen empires in 25-year steps. Nations that outgrow a third of the galaxy start to break up.
  - **Rulers & Dynasties (`src/sim/leaders.ts`)**: every nation has a line of named rulers with traits that affect war, unrest, and research. They are elected, inherit, die, or are overthrown, and disputed successions can split a nation.
  - **War & Peace (`src/sim/warfare.ts`)**: wars have goals, allies, exhaustion, recorded peace terms, and truces.
  - **Species & Culture (`src/sim/culture.ts`)**: peoples migrate, mix, and diverge into new species; faiths and creeds spread between worlds and unite or divide nations.
  - **Population (`src/sim/population.ts`)**: every world has children, workers, and elders who are born, study, work, move, and die. Workers staff farms, mines, factories, labs, and the fleet, so a shortage of them cuts output. Recruits lost in war are missed for a generation, educated nations research faster and crew better ships, and hardship causes unrest and emigration.
  - **Technologies (`src/sim/technology.ts`, `src/sim/breakthroughs.ts`)**: 70 technologies in seven fields, from farming to warfare. Nations study what suits their beliefs, what they lack, and what their allies know; some choices rule out others for good. They change production, upkeep, fleets, battles, births, schooling, loyalty, diplomacy, plagues, and expeditions. A few do more: harsh worlds are reshaped, spies steal secrets, captured capitals give up theirs, machines may revolt, and whole worlds can be shattered.
  - **Ages (`src/sim/ages.ts`)**: nations have golden ages, and dark ages in which technologies are forgotten and later rediscovered. Stagnant nations keep a home guard until they wake or break apart, old alliances sour, city-worlds that cannot be fed empty out, and nations with nobody left come to an end. Whatever keeps happening to one nation is told as one growing Chronicle entry.
  - **Crises (`src/sim/crises.ts`)**: plagues, machine revolts, and extragalactic swarms that force rivals into coalitions (**Galactic Crises** slider).
  - **Wild Space (`src/sim/wilds.ts`)**: nebulae, dead zones, creature nests, precursor guardians, and pirate havens that nations cannot settle until an expedition tames them. Frontiers that fail go back to the wild, so about as much of the galaxy stays unclaimed as the **Wild Space** slider asks for. At 0% there is none.
  - Includes a **Timeline Scrubber** (500 to 10,000 years at generation, and as many more as you simulate), **`+100y` / `+500y` / Live Sim** continuation (`advanceHistory`) that preserves custom edits, a **Galactic Chronicle** (deep time, major eras, named wars, and the full searchable record), and a **Galactic Nations** dossier drawer.
  - **Number of Nations** sets how many nations are alive when generation ends, up to 30 (one per five systems at most); left on Automatic, history decides.
  - Controllable **Empire Consolidation** and **Power Imbalance** sliders shape galaxies from fractured peer states to sprawling hegemonic superpowers.
- **Administration (`src/sim/administration.ts`)**
  - Each of the 18 governments divides its territory by its own rule: sectors and sub-sectors, equal populations, fleet bases, holy sites, trade junctions, bands or rays around the capital, branches of the lane network, species, or industries.
  - Every division, system, and world has an officeholder. An empire has dukes, counts, barons, and governors; a junta has marshals and colonels; a machine mind has numbered clusters. Small nations skip the upper posts.
  - Every kind of office has its own law of succession: inheritance, choice within the family, election, appointment, examination, ordination, purchase, seniority, seizure, acclamation, or replacement.
  - **Factions (`src/sim/factions.ts`)**: up to five or six per nation, of eight kinds, from war hawks to autonomists. Worlds and officials back whichever suits them, one is in power, and each judges the government on specific grievances. Discontent costs stability and leads to strikes, concessions, bans, coups and civil wars. Hive and machine minds have none.
  - Holders of the largest divisions have a character, a loyalty score, and ties of kinship, friendship, or rivalry (`src/sim/officials.ts`). These decide who rebels and who joins them, who replaces a fallen ruler, who changes sides in a war, who is dismissed, and how much a nation produces.
  - The **Divisions** map view, the nation and system panels, the tables, and printed sheets show them. They follow the borders as they stand; only names typed by the user are stored.
- **Ethics-Aligned 6×3 Government System (`src/sim/politics.ts`)**
  - **6 Authorities × 3 Sub-Types (18 total)** aligned with species ethics and traits, each with its own border tension, administrative sprawl, and way of dividing its territory:
    - **Democratic**: `Constitutional Republic`, `Workers Union`, `Elite Democracy`
    - **Oligarchic**: `Executive Directorate`, `Theocratic Conclave`, `Plutocratic Council`
    - **Dictatorial**: `Military Junta`, `Vanguard Autocracy`, `Divine Mandate`
    - **Imperial**: `Absolute Autocracy`, `Electoral Empire`, `Celestial Sultanate`
    - **Megacorp**: `Trade Consortium`, `Corporate Syndicate`, `Venture Technocracy`
    - **Gestalt**: `Neural Hive Mind`, `Machine Intelligence`, `Cybernetic Consensus`
- **Deep Bilateral Relations (`-100` to `+100`), Vassals & Federations (`src/sim/politics.ts`, `src/sim/history.ts`)**
  - Every contacted pair tracks bilateral opinion (`-100` to `+100`), **10 diplomatic stances**, and itemized modifiers: **Border Tension**, **Ideology**, **Expansion Fear/Threat**, **Trade**, **Trust**, **War Grievances**, and **Union Bond**.
  - **Vassal & Overlord System**: Subjugation via decisive war or diplomatic fealty under threat, subject treaties (`Tributary`, `Protectorate`, `March`, `Satrapy`, `Subsidiary`), subject loyalty (`-100..+100`), real tribute/subsidy flows, and independence wars.
  - **Multi-Nation Federations**: Allied nations or states facing a common feared hegemon unite into **Galactic Unions**, **Martial Alliances**, **Trade Leagues**, **Research Cooperatives**, or **Hegemonies** with cohesion tracking and collective defense deterrence.

### 6-Resource Economy, Physical Fleets & Real National Upkeep
- **Capacity-Bounded 6-Resource Economy & Real State Upkeep (`src/sim/economy.ts`)**
  - Models **Food, Ore, Energy → Alloys, Consumer Goods, Munitions** with strict planetary capacity limits, **orbital harvesting stations** (`MiningHub` / `EnergyHarvester`) required to extract uninhabitable planet & moon deposits, rival-blockaded hyperlane trade, and a **hard food-sustained population cap** (Ecumenopoleis must import food or suffer famine).
  - Deducts real itemized state upkeep so empires operate on tight, strategic budgets rather than runaway surpluses: **Military Fleets** (with over-naval-capacity surcharges), **Trade Convoys** (distance-scaled fuel & hull maintenance), **Orbital Stations**, logarithmic **Empire Administration & Sprawl**, and **Vassal Tribute / Subsidies**.
  - Tracks **Fiscal Health** (`Surplus` / `Balanced` / `Strained` / `Deficit`), **Naval Capacity**, **Fleet Maintenance Readiness**, **Munitions Readiness**, and **Stability**.
- **Physicalized Military Fleets & Merchant Convoys (`src/sim/fleets.ts`)**
  - Every empire fields named physical **Military Fleets** (`CapitalGuard`, `FrontierPatrol`, `StrikeForce`, `TradeEscort`, `VassalAux`) composed of real hull classes (**Corvettes, Destroyers, Cruisers, Battleships**) built from actual Alloy/Energy/Munitions output, taking battle casualties and downsizing under sustained deficits.
  - Active hyperlane trade corridors spawn physical **Trade Convoys** carrying real cargo tonnage with freighter hull counts and fuel costs.
  - Both military warships and merchant freighters animate live along 3D hyperlanes on the galaxy map and can be hovered or clicked to inspect their rosters, upkeep, and highlighted routes.

### Map Views, Styles & Export
- **3D Galaxy Canvas, 5 Map Modes & 10 Data Views (`src/render/GalaxyCanvas.tsx`, `src/render/empireBorders.ts`, `src/render/emblem.ts`)**
  - Smooth 3D pan/zoom/orbit camera, multi-layer parallax skybox, marching-squares organic empire borders, **cross-hatched borders for shared multi-nation star systems**, and auto-fitted **procedural heraldic emblems** + names.
  - **Political**, **Unions** (merged Federation & Overlord-Vassal bloc borders), **Hierarchy**, and **Space** map modes with **mode-aware space clicking**.
  - **Regions**, a flat atlas page: settled space in nested regions from the Deep Core to the Outer Rim, numbered trade routes, outlying powers, and a lettered grid with a scale (`src/render/regions.ts`). Regions grow with history and bulge along main roads.
  - *Color by* divisions, species, faith, factions, specialties, population, wealth, technology, resources or danger, with a legend (`src/render/lenses.ts`).
  - Five **map styles** (deep space, naval chart, old parchment, hologram, clean print) with your own fonts, colors and borders (`src/render/mapStyle.ts`). Styles also apply to PNG and SVG exports.

### Story Mode & Codex
- **Story mode (`src/sim/story.ts`, `src/components/StoryPlayer.tsx`)**
  - Flies the map through the turning points of the whole galaxy or of one nation, with a caption for each. Play, pause, step with the arrow keys, or open the codex page behind a scene.
- **Codex (`src/sim/codex.ts`, `src/components/Codex.tsx`)**
  - A page for every nation, ruler, war, species, faith, era, technology, crisis, wild region, notable world, federation, region, and star system. Names in the text link to their pages.

### Star Systems & Planets
- **Worlds with character (`src/sim/worlds.ts`, `src/sim/features.ts`)**
  - **Features**: 65 kinds, from singing crystals to world-trees, change what a planet yields and how it looks.
  - **Phenomena**: 17 kinds, such as supervolcanoes and ice ages, come and go. They kill or help, and leave scars.
  - **Local powers**: unions, crime families, cults, and others fight each other, take over planets, and sway the national factions.
  - **Mysteries** are studied over generations and end in one of several ways. **Wildlife** is hunted out, tamed, worshipped, or protected.
  - **Moons** gain mines, shipyards, prisons, monasteries, and hidden bases.
  - Each settled world keeps a timeline and may earn a reputation, such as the breadbasket of its nation. The **Character** card shows it all (`src/components/WorldPanel.tsx`), and features and phenomena can be edited.
- **Planets from orbit (`src/render/planetLook.ts`, `src/state/planet.worker.ts`)**
  - Each planet in the orbital view is a turning ball with its real surface, clouds, air, rings, and city lights, lit by its star. Zooming in follows the selected planet. Surfaces are worked out in the background, and a simpler look shows until they are ready.
- **Planet surfaces (`src/sim/surface.ts`, `src/render/surfacePaint.ts`, `src/components/SurfaceView.tsx`)**
  - Moons have maps of their own, and features, disasters, and local powers show on the surface: violet forests, frozen seas, glowing craters, rings, and elevators.
  - From the orbital view, zoom down to any world as a globe or flat map with land, seas, rivers, climate, ruins, and cities. Cities sprawl by population and wealth, with fields, suburbs, and roads between them; spaceports, mines, power fields, laboratories, bases, ruins, and peaks are drawn too (`src/render/settlements.ts`). View terrain, temperature, elevation, or night lights, rename places, and save the map as an image.
  - Stories, codex pages, and surfaces are worked out from the galaxy when opened, so they never change what a seed produces. Only the names you give to places are saved.
- **Specialized worlds (`src/sim/specialties.ts`, `src/sim/specialize.ts`)**
  - Nations with at least four worlds give up to about half of them to a single task. There are 20 kinds: agri, mining, reactor, forge, factory, shipyard, arsenal, fortress, penal, market, chancery, university, hospital, shrine, pleasure, garden, memorial, and hive worlds, plus nexus and brood worlds for hive and machine minds. Some have local names, such as fishery or solar worlds.
  - A nation chooses by what it is short of, what it believes, and what suits the world. Each kind does one thing far better and others worse, and changes the nation's fleets, battles, births, research, factions, or faith.
  - Worlds grow from young to established to great over the centuries. Along the way they suffer strikes, blights, mutinies, and mined-out seams, and great forges can ruin their own climate.
  - The work shows on the ground and from orbit: fields from coast to coast, strip mines, glowing foundries, dock rings, and seas of towers (`src/render/workMarks.ts`).
- **City maps (`src/render/cityPlan.ts`)**: streets, districts, and landmarks of any city, laid out from its coast, climate, people, faith, local powers, and past.
- **Stations and moon bases (`src/render/stationPlan.ts`)**: numbered deck plans for each kind of station and base.
- **Ships (`src/render/shipDesign.ts`)**: every nation has six ship classes in the style of the species that builds them, armed with the technologies it knows. Plans and ships can be saved as images.
- **3D Orbital System Drill-Down (`src/components/SystemModal.tsx`, `src/render/SystemCanvas3D.tsx`)**
  - Double-click any star system (or click *Open System Orbital View*) to inspect & edit individual planets, moons, stations, per-body nation ownership, and orbital harvesters in 3D.

### Live Editing, Export & Speed
- **Background simulation (`src/state/sim.worker.ts`)**
  - Generating, regenerating, and advancing by 100 or 500 years run in a web worker with progress and a cancel button, so the page stays responsive. Continuous **Run** still works on the page itself.
- **Reactive Live Editor & Export (`src/App.tsx`, `src/export/exporters.ts`)**
  - Paint empire territories, create custom nations, edit names/colors/emblems/lore, add/remove hyperlanes, and watch trade convoys, fleet patrols, borders, and national budgets recompute live.
  - Export/Import `.json` saves, `.png` map snapshots, and layered `.svg` vector maps (with cross-hatched shared zones and embedded procedural emblems).

### Lane Classes & Trade Routes
- Hyperlanes come in four classes: **local lanes**, **collectors**, **arterials** and **hyperways** (`src/sim/roads.ts`). All of them start as local lanes in Year 0.
- **They emerge from the simulation.** Each generation, freight, travellers between populous worlds, and navies take the quickest way there. Nations widen the lanes that fill up, as far as their technology and budget allow, and wider lanes are quicker, so they draw more traffic.
- **They feed back into history.** Wide lanes extend trade, boost industry, attract settlers, carry plagues and faiths, and guide invasions. Nations go to war over them, battles damage them, and neglected ones shrink.
- Long hyperways are named in the Chronicle when they open and when they fall apart.

### Map Editor
- **Add, move, change and delete** stars, worlds, nations and hyperlanes, and paint territory with an adjustable brush (`src/edit/operations.ts`).
- **Markers and notes** of your own, which can be attached to a star.
- **Lock** the stars and nations you like, then **regenerate the rest** (`src/edit/regenerate.ts`).
- **Name lists:** rename stars from your own list, or have similar names made up (`src/edit/names.ts`).
- **Reset** the generator settings or the map layers to their defaults with one button.
- **Undo and redo**, automatic saving in the browser, and a library of named maps. Maps never leave your device unless you export them.

### Change History
- **Step in at any year (`src/sim/interventions.ts`)**: end a reign, start or stop a war, grant a technology, split a nation, or bring a golden age, a dark age, a plague, or an invasion. History then runs on from there.
- **Compare (`src/sim/compare.ts`, `src/components/CompareDialog.tsx`)**: the original is kept as a map of its own. See both side by side in any year, with the nations and events that differ.
- Changes are part of share links. A map edited by hand can only have its present changed, because its past cannot be replayed.

### Tools for Game Masters & Writers
- **Adventures (`src/gm/hooks.ts`)**: ideas drawn from what is really happening, nearest to the party first. Keep, edit, and mark them on the map.
- **Party tracker (`src/gm/party.ts`)**: moves the players along hyperlanes, counts the days, keeps a journal, and can hide every star they have not discovered from the player view.
- **Encounters (`src/gm/encounters.ts`)**: a d20 table for any star, hyperlane, nation, or wild region, based on who lives and fights there.
- **People (`src/gm/cast.ts`)**: a manner, a goal, and a secret for every ruler, leading official, and local leader, all of which can be rewritten.
- **Travel times** along hyperlanes by ship class, with your own scale and speed, and an option to avoid dangerous space (`src/sim/routing.ts`).
- **Tables** of every system, nation, world, species and marker: sort, search and export as CSV.
- **Printable system sheets.**
- **Player view:** mark stars and markers as secret, then show the map or export a copy with the secrets, hidden moon bases, adventures, characters, and journal removed from the data (`src/edit/playerView.ts`).
- **Share links** that recreate an unedited galaxy (`src/export/share.ts`). Edited maps are shared as a file.

---

## How the Systems Feed Into Each Other

```mermaid
flowchart LR
    AST["Astrophysics & Hyperlanes (Gravity, 5-Tier Hierarchy, Planets)"] --> CIV["Civilizations & 6x3 Governments (Species, Ethics, Authority)"]
    AST --> ECO["6-Resource Economy & Trade (Extraction, Blockades, Convoys)"]
    CIV --> DIPLO["Diplomacy (-100..+100) & Unions (Vassals / Federations)"]
    ECO -->|"Trade Volume (+Opinion) & Tribute"| DIPLO
    DIPLO -->|"Rival Blockades & Vassal Treaties"| ECO
    ECO -->|"Alloys, Energy, Munitions & Upkeep Limits"| MIL["Physical Military Fleets & Warfare"]
    MIL -->|"Fleet Upkeep & Over-Cap Surcharges"| ECO
    DIPLO -->|"Tension, Fear & Collective Defense"| MIL
    MIL -->|"Conquests, Shared Systems, Grievances & Subjugation"| DIPLO
    MIL -->|"Borders, Warships & Battles"| MAP["3D Galaxy Map, Unions Mode & Live Editor"]
    ECO -->|"Convoys & National Budgets"| MAP
    CIV -->|"Offices & Territory"| OFF["Officials, Loyalty & Succession"]
    OFF -->|"Rebellions, Coups & Defections"| MIL
    OFF -->|"Governance"| ECO
    AST --> WILD["Wild Space (Nebulae, Nests, Pirates)"]
    WILD -->|"Lost Expeditions & Raids"| MIL
    CIV --> READ["Chronicle, Story & Codex"]
    MIL --> READ
    AST --> SURF["Planets from Orbit & Surface Maps"]
    CIV -->|"Cities & Industry"| SURF
    MAP -->|"Live Edits Recompute All"| ECO
```

For full subsystem breakdowns, causal loops, and the module-by-module feed matrix, read **[FEATURES_MAP.md](FEATURES_MAP.md)**.

---

## Project Structure

```text
src/
├── sim/
│   ├── gravity.ts        # 3D N-body gravitational formation & morphology presets
│   ├── hierarchy.ts      # Watertight 5-tier Voronoi spatial subdivision
│   ├── systems.ts        # Stars, Stellaris planets, moons & hyperlane density network
│   ├── reshape.ts        # Shapes gravity does not make, drawn shapes, quadrant & sector maps
│   ├── beyond.ts         # Lanes that leave a smaller map, and what comes in along them
│   ├── focus.ts          # One region as a map of its own
│   ├── interventions.ts  # Changes made to history by hand
│   ├── compare.ts        # Two versions of a galaxy side by side
│   ├── ownership.ts      # Multi-nation shared star system ownership & border shares
│   ├── politics.ts       # 6x3 ethics-aligned governments & -100..+100 bilateral diplomacy
│   ├── fleets.ts         # Physical military fleets, naval capacity & trade convoys
│   ├── economy.ts        # 6-resource economy, blockaded routing & itemized state upkeep
│   ├── history.ts        # Procedural history, wars, vassals, federations & advanceHistory
│   ├── deepTime.ts       # Billions of years before Year 0: life, sapience & precursors
│   ├── leaders.ts        # Rulers, traits, successions & coups
│   ├── warfare.ts        # War goals, allies, exhaustion, treaties & truces
│   ├── culture.ts        # Migration, new species, faiths & unrest
│   ├── population.ts     # Ages, jobs, education, migration, manpower & war losses
│   ├── administration.ts # Territorial divisions, offices & succession laws for each government
│   ├── factions.ts       # Parties & movements: followers, grievances, strikes, purges, plots & civil wars
│   ├── features.ts       # Catalog of world features, phenomena, local powers, mysteries, wildlife & moon uses
│   ├── specialties.ts    # Catalog of specialized worlds, with what each gives & costs
│   ├── specialize.ts     # How nations give worlds a task & how that goes over the centuries
│   ├── worlds.ts         # The life of each world: disasters, powers, discoveries, reputations & moons
│   ├── officials.ts      # Loyalty, ties, rebellions, coups & defections of top officials
│   ├── wilds.ts          # Wild regions, expeditions, raids & lost frontiers
│   ├── roads.ts          # Lane classes, traffic & named trade routes
│   ├── routing.ts        # Shortest routes & travel times
│   ├── technology.ts     # 70 technologies, how nations choose them & what they change
│   ├── ages.ts           # Golden & dark ages, stagnation, fallen-out allies, declining city-worlds & grouped events
│   ├── breakthroughs.ts  # Reshaping worlds & shattering them
│   ├── crises.ts         # Plagues, machine revolts & swarms
│   ├── context.ts        # State shared by the history systems within one step
│   ├── generator.ts      # Top-level galaxy orchestration & snapshot lookup
│   ├── narrative.ts      # Event wording, battle descriptions & name helpers
│   ├── chronicle.ts      # Named wars, major eras & fallen empires, derived from the event log
│   ├── story.ts          # Scenes & captions for story mode
│   ├── codex.ts          # Linked pages about everything in the galaxy
│   ├── surface.ts        # Terrain, climate, rivers, cities & sites of one world
│   ├── progress.ts       # Progress reports from long work
│   ├── prng.ts           # Seeded random numbers & made-up names
│   └── *.test.ts         # Vitest suites, beside the code they cover (also in other folders)
├── edit/                 # Editing operations, name lists, regeneration around locks & player view
├── state/                # Undo history, autosave, map library & background workers
│   ├── sim.worker.ts     # Builds galaxies away from the page (with simClient.ts & simJobs.ts)
│   └── planet.worker.ts  # Works out planets seen from orbit (with planetLooks.ts)
├── render/
│   ├── GalaxyCanvas.tsx  # 3D galaxy renderer, live animated fleets/convoys & skybox
│   ├── empireBorders.ts  # Marching-squares borders, cross-hatching & mode-aware clicks
│   ├── labelLayout.ts    # Nation label sizing by system count & collision-free placement
│   ├── lenses.ts         # Data views (divisions, species, faith, population, …)
│   ├── drawWilds.ts      # Outlines & names of wild regions
│   ├── regions.ts        # Regions of settled space, roads & grid for the Regions view
│   ├── drawRegions.ts    # Draws the Regions view
│   ├── svgCanvas.ts      # Lets the same drawing code write SVG
│   ├── mapStyle.ts       # Map styles, fonts & backgrounds
│   ├── markers.ts        # Marker icons (Canvas & SVG)
│   ├── emblem.ts         # Procedural heraldic nation emblem generator (Canvas & SVG)
│   ├── SystemCanvas3D.tsx# 3D orbital star system viewer
│   ├── planetLook.ts     # Planets as lit, turning globes with clouds, air & rings
│   ├── surfacePaint.ts   # Paints a world's surface as a globe or flat map
│   ├── worldMarks.ts     # Draws wonders, disasters, strongholds & herds on a world
│   ├── workMarks.ts      # Draws fields, foundries, docks & other work on specialized worlds
│   ├── settlements.ts    # Cities, fields, roads, sites & night lights
│   ├── plan.ts           # Shapes, building styles & export shared by all plans
│   ├── cityPlan.ts       # Street plans of cities
│   ├── stationPlan.ts    # Deck plans of stations & moon bases
│   └── shipDesign.ts     # Ship classes of each nation
├── gm/
│   ├── hooks.ts          # Adventures found in the state of the galaxy
│   ├── encounters.ts     # d20 encounter tables
│   ├── cast.ts           # Manner, goal & secret of everyone who matters
│   └── party.ts          # Where the players are & what they have discovered
├── components/
│   ├── LeftSidebar.tsx   # Generator controls with (i) help, Layers, Editor & Atlas
│   ├── RightInspector.tsx# Overview, Empire, Federation, Fleet, Convoy, System & Region views
│   ├── NationsDrawer.tsx # Filterable nations dossier, itemized upkeep & bilateral relations
│   ├── NationLife.tsx    # Ruler, peoples, creed, wars & technologies of one nation
│   ├── PopulationPanel.tsx# Ages, work, living conditions & population history
│   ├── AdministrationPanel.tsx# Divisions, officeholders & their relations
│   ├── WildPanel.tsx     # What lives in a wild region & what it takes to settle it
│   ├── StoryPlayer.tsx   # Story mode controls & captions
│   ├── FocusBar.tsx      # Steps between regions of a focused map
│   ├── ShapePainter.tsx  # Drawing of a custom galaxy shape
│   ├── Codex.tsx         # Codex search & pages
│   ├── SurfaceView.tsx   # Planet map with its views & places
│   ├── WorldPanel.tsx    # A world's features, powers, mystery, wildlife & history
│   ├── BusyVeil.tsx      # Progress & cancel while a galaxy is built
│   ├── StylePanel.tsx    # Map style, fonts, colors & borders
│   ├── ChronicleDrawer.tsx# Deep time, major eras, named wars, full record & timeline jumping
│   ├── SystemModal.tsx   # Orbital system drill-down & planetary/station editor
│   ├── EditorPanels.tsx  # Star, nation, world, marker, name & regeneration cards
│   ├── ChangeHistoryDialog.tsx, CompareDialog.tsx # Alternate histories
│   ├── PlanDialog.tsx    # City, station & base plans
│   ├── ShipsPanel.tsx    # Ships of a nation
│   ├── GameMasterDialog.tsx # Adventures, party, encounters & people
│   ├── useModal.ts       # Escape, Tab & focus for every window
│   ├── CrashScreen.tsx   # Way back when a screen fails
│   ├── Tour.tsx          # Short tour on the first visit
│   ├── TablesDialog.tsx  # Sortable tables & CSV
│   ├── SystemSheet.tsx   # Printable page for one system
│   ├── RoutePanel.tsx    # Travel times
│   └── MapsDialog.tsx    # Saved maps, sharing & files
├── export/
│   ├── share.ts          # Links that recreate a galaxy
│   └── exporters.ts      # JSON save/load, PNG export & layered SVG vector export
└── types/
    └── galaxy.ts         # Core data structures, configs, map modes & selection targets
```

---

## Getting Started

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```
