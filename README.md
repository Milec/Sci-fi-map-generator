# Aether — Sci-Fi Galaxy Map & History Generator

**Live Website:** [https://milec.github.io/Sci-fi-map-generator/](https://milec.github.io/Sci-fi-map-generator/)

An Azgaar-inspired interactive 3D sci-fi galaxy map generator, grand-strategy history simulator, and worldbuilding editor built with **Vite + React + TypeScript**.

> **Want to see how the simulation, economy, fleet, and diplomacy systems connect?** See the **[Features & Systems Feedback Map](FEATURES_MAP.md)** for causal diagrams and the system-to-system dependency matrix.

**Overview**
- Generate a galaxy from a 3D gravity simulation, then simulate billions of years of prehistory and up to 10,000 years of empires, officials, factions, wars, faiths, and crises.
- Watch galactic history in **Story** mode, or browse full records in **History** and the cross-linked **Codex**.
- Drill down from the galaxy map into 3D star systems, planetary globes, surface maps, and city street plans. Worlds model days, seasons, tides, food webs, and staple crops, and develop features, disasters, local powers, and dedicated specializations (forge worlds, agri-worlds, fortress worlds, and 17 others).
- Track language families as they diverge, borrow vocabulary, and go extinct, and trace event causal chains.
- Inspect faiths with creation myths and holy days, notable figures (prophets, scientists, commanders, reformers), laws and social classes, city histories, and daily customs.
- **Export Book** for the full galaxy or a single nation—including maps, family trees, timelines, and lexicons—as printable HTML or text-only Markdown for notes apps like Obsidian.
- Follow named warships from launch to wreck, embassies and exposed plots, trading companies, pirate crews, and migrant communities.
- **Search** everything with a name from one box (`Ctrl+K` or `/`).
- **Branch history** at any year with custom interventions and compare the resulting timeline side by side with the original.
- Run tabletop campaigns with built-in **Game Master** tools: adventure hooks, d20 encounter tables, NPC profiles, fog of war, and a party tracker.
- Open a **Battle Map** for nearly any place in the galaxy (ship decks, stations, towns, factories, crash sites, caves, wilderness) and save it as an image, a print, or a **Foundry VTT** scene with walls, doors, and lighting.
- Upload the battle map of your party's own **ship** and crash it on any world.
- Edit any system, nation, hyperlane, or map style live, then export to PNG, SVG, CSV, or JSON.

---

## Key Features

### Astrophysics, Hierarchy & Hyperlanes
- **Gravitational Galaxy Formation (`src/sim/gravity.ts`)**
  - Simulates 3D star orbits under a central supermassive black hole (with core clearance), dark matter halo potential, spiral/bar/ring density perturbations, and local self-gravity clumping.
  - Includes **Grand Spiral**, **Barred Spiral**, **Ring Galaxy**, **Elliptical Halo**, and **Colliding Galaxies** presets, plus a **Replay Gravity Formation** animation and **Gravity Vector Field** overlay.
- **Additional Shapes & Regional Scopes (`src/sim/reshape.ts`, `src/sim/beyond.ts`)**
  - Supports **Satellite Galaxies**, **Twin Cores**, **Tidal Tail**, **Irregular**, **Shattered Islands**, and **Draw Your Own** custom galaxy outlines.
  - **Scope** maps a full galaxy, one quadrant, or one sector. Regional maps include edge gateways connected to external trade leagues, empires, war zones, and frontiers that generate incoming trade, technology, refugees, and raids.
- **5-Tier Galactic Hierarchy (`src/sim/hierarchy.ts`)**
  - Subdivides space into **Galaxy → 4 Quadrants → Super Sectors → Sectors → Sub-Sectors → Star Systems** using Sutherland–Hodgman half-plane clipping and spatial clustering.
  - Provides zoom-adaptive borders and labels plus a collapsible **Atlas** tree.
- **Region Focus (`src/sim/focus.ts`, `src/components/FocusBar.tsx`)**: isolates any quadrant, sector, or sub-sector into a focused map. Map modes, Nations, History, Tables, Story, and image exports automatically filter to that region.
- **Star Systems & Hyperlane Density (`src/sim/systems.ts`)**
  - Classifies habitable worlds (`Continental`, `Ocean`, `Desert`, `Arctic`, `Gaia`, `Relic`, `Tomb`, `Ecumenopolis`, etc.) and uninhabitable deposit bodies (`GasGiant`, `IceGiant`, `Molten`, `Barren`, `Shattered`, etc.) with natural moons.
  - **Hyperlane Density** (`0%` pure MST chokepoints to `100%` open web) guarantees full graph connectivity. Every generator control has an inline `(i)` help button.

### Civilizations, 6×3 Governments, Diplomacy & Unions
- **Procedural History Simulation (`src/sim/history.ts`)**
  - **Prehistory (`src/sim/deepTime.ts`)**: models billions of years of abiogenesis, complex life, sapience, and a vanished precursor civilization prior to **Year 0 (first FTL flight)**.
  - From Year 0 onward, simulates expansion, wars, sieges, megastructures, **Ecumenopolis** conversions, schisms, and fallen empires in 25-year epochs. Overextended empires exceeding one third of the galaxy face fragmentation pressure.
  - **Rulers & Dynasties (`src/sim/leaders.ts`)**: tracks named rulers with traits affecting warfare, unrest, and research. Rulers take power through elections, inheritance, or coups, and disputed successions can fracture states.
  - **Ruling Families (`src/sim/dynasties.ts`)**: tracks births, marriages, deaths, and feuds for every ruling house. Branches split, lines die out, regents govern for underage heirs, missing heirs return as claimants, and dynastic marriages settle domestic feuds or spark foreign succession wars. Relatives command fleets, and deposed houses retain local strongholds.
  - **War & Peace (`src/sim/warfare.ts`)**: tracks war goals, allies, war exhaustion, peace treaties, and truces.
  - **Species & Culture (`src/sim/culture.ts`)**: simulates migration, demographic mixing, speciation, and spreading faiths that align or divide states.
  - **Origins & Languages (`src/sim/species.ts`, `src/sim/tongue.ts`)**: each species has physical appearance, a preferred climate, an ecological niche that shapes its ethics, and a procedural language for personal and place names. Descendant species inherit modified versions of all four.
  - **Species Designer (`src/components/SpeciesDesigner.tsx`)**: design up to six custom species, assign an optional home star and FTL era, and spawn them alongside procedural species during generation.
  - **Population (`src/sim/population.ts`)**: models children, working-age adults, and elders across births, education, employment, migration, and mortality. Workers staff farms, mines, factories, labs, and fleets; manpower losses degrade fleet capacity for a generation, education accelerates research and crew quality, and low prosperity drives unrest and emigration.
  - **Technologies (`src/sim/technology.ts`, `src/sim/breakthroughs.ts`)**: 70 technologies across seven fields. Nations prioritize technologies based on ethics, shortages, and allies; four mutually exclusive pairs lock out competing paths. Technologies modify production, upkeep, combat, demographics, loyalty, diplomacy, crisis resistance, terraforming, espionage, machine revolts, and world-shattering weapons.
  - **Ages (`src/sim/ages.ts`)**: simulates Golden Ages and Dark Ages (where technologies can be lost and rediscovered), stagnant empires, alliance breakdowns, ecumenopolis famines, and state extinctions. Repeated events for one nation are grouped into summary History entries.
  - **Crises (`src/sim/crises.ts`)**: galaxy-wide plagues, machine revolts, and extragalactic invasions that force temporary coalitions (**Galactic Crises** slider).
  - **Wild Space (`src/sim/wilds.ts`)**: untamed nebulae, dead zones, creature nests, precursor guardians, and pirate havens that block colonization until cleared by expeditions. Abandoned frontiers can revert to wild space to maintain the target share (**Wild Space** slider; set to `0%` to disable).
  - Includes a **Timeline Scrubber** (500–10,000 years at generation plus unlimited continuation), **`+100y` / `+500y` / Run** live simulation (`advanceHistory`) preserving manual edits, a **Galactic History** drawer (Prehistory, Major Eras, Wars, and searchable Event Log), and a **Galactic Nations** dossier drawer.
  - **Number of Nations** sets the target count of active empires at generation end (up to 30, capped at one per five systems), or leaves the count to the simulation on Automatic.
  - **Empire Consolidation** and **Power Imbalance** sliders tune galaxy balance from fragmented peer states to dominant superpowers.
- **Administration (`src/sim/administration.ts`)**
  - Each of the 18 government sub-types partitions territory by its own rule: sectors, equal populations, fleet bases, holy sites, trade hubs, radial bands, hyperlane branches, species, or economic roles.
  - Every division, system, and planet is assigned a titled officeholder (dukes, marshals, directors, numbered gestalt nodes, etc.). Small nations omit upper tiers.
  - Supports 11 succession laws: inheritance, dynastic selection, election, appointment, examination, ordination, purchase, seniority, seizure, acclamation, and replacement.
  - **Factions (`src/sim/factions.ts`)**: up to 5–6 domestic factions per nation across 8 archetypes. Worlds and officials back aligned factions; one faction holds power while each evaluates government approval on specific issues. Low approval drains stability and triggers strikes, concessions, bans, coups, or civil wars. Gestalt nations have no factions.
  - **Officials (`src/sim/officials.ts`)**: top division holders track traits, loyalty scores, and kinship, friendship, or rivalry ties. These drive rebellions, succession claims, wartime defections, dismissals, and local productivity.
  - Visible in the **Divisions** map lens, nation/system panels, data tables, and printable sheets. Office assignments derive from current borders; only user-edited names are persisted.
- **Ethics-Aligned 6×3 Government System (`src/sim/politics.ts`)**
  - **6 Authorities × 3 Sub-Types (18 total)** matched to species ethics and traits, each with distinct border tension, administrative sprawl, and internal division structure:
    - **Democratic**: `Constitutional Republic`, `Workers Union`, `Elite Democracy`
    - **Oligarchic**: `Executive Directorate`, `Theocratic Conclave`, `Plutocratic Council`
    - **Dictatorial**: `Military Junta`, `Vanguard Autocracy`, `Divine Mandate`
    - **Imperial**: `Absolute Autocracy`, `Electoral Empire`, `Celestial Sultanate`
    - **Megacorp**: `Trade Consortium`, `Corporate Syndicate`, `Venture Technocracy`
    - **Gestalt**: `Neural Hive Mind`, `Machine Intelligence`, `Cybernetic Consensus`
- **Bilateral Diplomacy (`-100` to `+100`), Vassals & Federations (`src/sim/politics.ts`, `src/sim/history.ts`)**
  - Contacted nations track bilateral opinion (`-100` to `+100`), **10 diplomatic stances**, and itemized modifiers: **Border Tension**, **Ideology**, **Expansion Fear**, **Trade**, **Trust**, **War Grievances**, and **Union Bond**.
  - **Embassies, Pacts & Disputes (`src/sim/diplomacy.ts`)**: nations exchange envoys and sign trade agreements, research exchanges, non-aggression pacts, and secret alliances. Border disputes over single stars can be settled or lead to war, and beaten states may hand over hostages.
  - **Secret Operations**: sabotage, industrial espionage, bribery, paid unrest, assassination, leaked letters, and hired pirates. Plots can be exposed years later, and wars record which quarrel or plot caused them.
  - **Vassals & Overlords**: subjugation via war or diplomatic fealty, five subject treaties (`Tributary`, `Protectorate`, `March`, `Satrapy`, `Subsidiary`), subject loyalty (`-100..+100`), tribute/subsidy flows, and independence wars.
  - **Federations**: allied states or nations facing a common threat form **Galactic Unions**, **Martial Alliances**, **Trade Leagues**, **Research Cooperatives**, or **Hegemonies** with cohesion tracking and collective defense.

### 6-Resource Economy, Physical Fleets & National Upkeep
- **Capacity-Bounded 6-Resource Economy (`src/sim/economy.ts`)**
  - Models **Food, Ore, Energy → Alloys, Consumer Goods, Munitions** under planetary capacity caps, **orbital harvesters** (`MiningHub` / `EnergyHarvester`) for uninhabitable planet and moon deposits, rival-blockaded hyperlane trade, and a **hard food-sustained population cap** (Ecumenopoleis rely on food imports to avoid famine).
  - Deducts itemized national upkeep every epoch: **Military Fleets** (with over-naval-capacity surcharges), **Armies & Garrisons**, **Trade Convoys** (distance-scaled fuel and hull maintenance), **Orbital Stations**, logarithmic **Administration & Sprawl**, and **Vassal Tribute / Subsidies**.
  - Tracks **Fiscal Health** (`Surplus` / `Balanced` / `Strained` / `Deficit`), **Naval Capacity**, **Fleet Maintenance Readiness**, **Munitions Readiness**, and **Stability**.
- **Physical Military Fleets & Merchant Convoys (`src/sim/fleets.ts`)**
  - Empires field named **Military Fleets** (`CapitalGuard`, `FrontierPatrol`, `StrikeForce`, `TradeEscort`, `VassalAux`) composed of **Corvettes, Destroyers, Cruisers, and Battleships** funded by Alloy, Energy, and Munitions output, taking battle casualties and downsizing during sustained deficits.
  - Active trade corridors spawn physical **Trade Convoys** carrying cargo tonnage with freighter hull counts and fuel upkeep.
  - Both fleets and convoys animate along 3D hyperlanes and can be clicked to inspect rosters, upkeep, and routes.
- **Named Warships (`src/sim/navy.ts`)**
  - Every fleet has a flagship built at a real shipyard, and large navies have several more ships known by name. Each keeps a record of its launch, refits, battles, and end.
  - Fleets remember battle honors and gain or lose crew quality, which changes how well they fight. Unpaid crews mutiny, ships change sides in secessions, and rival launches start arms races.
  - Ships can be captured, surrendered by treaty, lost in wild space, or destroyed. Wrecks stay where they fell and have their own battle maps.
- **Companies (`src/sim/companies.ts`)**: shipping lines, mining houses, banks, arms makers, trading companies, and salvage companies. They open offices across borders, add to national output, bail out governments, and can outlast the nation that chartered them. Shared trade makes war less likely; arms makers make it more so. They sell rare goods, pay for expeditions, carry technology between their offices, and lobby for or against new laws. A government in trouble may seize one.
- **Pirate Crews (`src/sim/pirates.ts`)**: pirate havens have a named crew with a captain, stolen warships, and prizes. Some are paid in secret to raid a rival, and all can be pardoned, broken up, or destroyed. They hire from refugee camps and raise the price of trade nearby.

### Distance, Finance & Causes
- **Distance & Delay (`src/sim/distance.ts`)**: hyperlane transit times govern communication lag to the capital. Remote provinces exercise greater local autonomy, remit lower taxes, and drift culturally; colonists avoid isolated outposts, fleets lose supply effectiveness over long supply lines, and battles can occur after peace is signed.
  - **Ship Speed** (slow, standard, fast) and **Messages** (courier ships, relay stations, instant) are configured in **Create** and preserved in share links.
- **Public Finance (`src/sim/finance.ts`)**: tracks GDP, taxes, spending, public debt, interest rates, inflation, and income inequality for non-Gestalt nations. Credit booms risk financial crashes that propagate along trade routes, and overleveraged states default.
- **Prices & Regional Goods (`src/sim/economy.ts`, `src/sim/goods.ts`)**: each world calculates local prices from supply and freight distance. Twelve regional goods spawn on specific world types; nations trade, suffer shortages, and wage war over them.
- **Cause & Effect (`src/sim/causes.ts`, `src/sim/motives.ts`)**: events store causal links to antecedent events. **Causes** in the Event Log traces chains in both directions, **Turning Points** in History ranks events with the largest downstream impact, and the Codex explains why extinct nations collapsed.

### Languages & Customs
- **Language Families (`src/sim/language.ts`, `src/sim/tongue.ts`)**: languages diverge over centuries across political borders or distance from the capital, applying systematic sound changes across the lexicon for comparative lineage. Nations designate an official language and may suppress or ban minority languages; shared language improves bilateral relations.
- **Trade Languages, Loanwords & Extinction**: trade networks establish lingua francas, vocabulary borrows across contact zones, and minority languages can go extinct.
- **Etymology (`src/sim/tongue.ts`, `src/sim/etymology.ts`)**: each language builds personal, dynastic, star, nation, species, and city names from its lexicon and displays source language and English glosses (e.g., “Long Gate” or “Slow Moon of the Bitter Loom”). Officials take names from the active administrative language at appointment. Legacy saves retain original names without glosses.
- **Renamed Stars**: conquerors may rename systems and liberated populations may restore prior names, with historical names preserved on record.
- **Earth-Inspired Cultures (`src/sim/cultures.ts`)**: optional historical Earth cultural templates (Roman, Greek, Russian, Norse, German, Welsh, Egyptian, Persian, Arabic, Turkish, Mongolian, Indian, Chinese, Japanese, Māori, Aztec, Inca, Swahili) supply vocabulary, naming conventions, titles (with English equivalents), customs, and city landmarks without altering species ethics, government, or power. Controlled by the **Earth-Inspired Cultures** slider (0%–100%).
- **Humans**: with the *Humans* switch on (default for new maps), one of the galaxy's early species is human, with its own homeworld and history. Share links and saves from before the switch open without them. Human is also a body type in the species designer.
- **Laws, Customs & Calendars**: justice, inheritance, marriage, funerals, hospitality, labor norms, and calendar eras attach to languages rather than species and evolve over time.

### Faith, People & Society
- **Religion (`src/sim/religion.ts`)**: each faith defines doctrines, creation myths, afterlife beliefs, clergy, taboos, holy days, and pilgrimage sites. Sects split over named doctrinal disputes. Faiths influence law, warfare, and calendars, and nations contest holy worlds.
- **Notable People (`src/sim/figures.ts`)**: tracks dated biographies for prophets, scientists, explorers, commanders, artists, reformers, merchants, and rebels who found faiths, drive discoveries, command fleets, face capture, or seize power.
- **Law & Society (`src/sim/law.ts`)**: nations maintain laws governing labor, rank, citizenship, schooling, and courts that determine social classes, crime, output, and unrest. Reform movements emerge from grievances and succeed, stall, or are suppressed.
- **City History (`src/sim/cities.ts`)**: tracks city founders, founding dates, former names, sackings, disasters, and reconstruction; city plans render historic quarters and ruins.
- **Daily Life (`src/sim/daily.ts`)**: derives cuisine, dress, architecture, music, literature, and festivals from climate, staple crops, species anatomy, faith, and language, including cross-border cultural trends.

- **Migrant Communities (`src/sim/migrants.ts`)**: people who move for work, war, or hardship settle together on foreign worlds. They keep a name and a language, send money home, improve relations between the two nations, and can blend in, return, or be attacked or expelled. They bring their faith, words, festivals, crops, and diseases with them. Exiles of a fallen nation fight for whoever is at war with its conqueror, and may go home when a new state rises on its old worlds.

### Warfare & Campaigns
- **Armies & Ground Combat (`src/sim/armies.ts`, `src/sim/troops.ts`, `src/sim/landings.ts`)**
  - Soldiers come out of the serving population: about a third form named **field armies**, more garrison the worlds, and the rest crew the ships. Seven kinds of troops (levies, line infantry, armor, drop troops, guards, combat machines, and war broods) depend on technology, law, government, and species.
  - Armies are raised on a home world, train, lose veterans, take commanders, and carry a record of their battles. Fleets carry only as many as their naval weight allows; the rest hold borders, occupied worlds, and capitals.
  - Winning the orbit no longer wins the system. Attackers land world by world against garrisons, armies, and militia. Terrain, cities, fortress worlds, gravity, supply distance, sieges, unrest, and kinship decide who holds. Worlds can fall, hold out, surrender, or be left blockaded.
  - The dead come out of the population. Thin garrisons invite risings, armies change sides in secessions, unpaid or treaty-bound nations field fewer soldiers, and palace guards choose a side in coups.
  - Allies send armies to each other's landings and share the losses. Local militias, unions, smugglers, cults, a disloyal governor, a holy site, a shared language, beasts, fevers, and ruins all change how a world is defended.
  - Garrisons spread the state's language and faith, soldiers carry plagues home, veterans push for civil rights, unpaid armies desert when a state defaults, and war planners weigh who has soldiers to spare. Long fights leave an old front line on the planet map, with a battle map of its own.
  - Shown on each nation's **Military** tab, in fleet, star, and army inspectors, on the map as pennants, in the **Troops** view, and in the codex, tables, war pages, and battle maps.
- **Campaigns (`src/sim/campaigns.ts`, `src/components/FrontMap.tsx`)**: battles log participating forces, commanders, siege duration, and supply distance. Captured systems remain occupied until settled by treaty and risk local uprisings. Peace treaties itemize terms, and each war includes a year-by-year frontline map.

### Book Export
- **Export Book (`src/export/book.ts`, `src/components/BookDialog.tsx`)**: accessible from **Maps** or **Book** on a nation's page. Select chapters to open a printable view, download standalone offline HTML, or export text-only Markdown for notes apps like Obsidian. Player View omits hidden systems and GM notes.

### Map Views, Styles & Export
- **3D Galaxy Canvas, 5 Map Modes & 15 Data Views (`src/render/GalaxyCanvas.tsx`, `src/render/empireBorders.ts`, `src/render/emblem.ts`)**
  - 3D pan/zoom/orbit camera, parallax skybox, marching-squares empire borders, **cross-hatched borders for shared multi-nation star systems**, and auto-fitted **procedural nation emblems** and labels.
  - **Political**, **Unions** (merged Federation & Overlord-Vassal bloc borders), **Hierarchy**, and **Space** modes with mode-aware hit testing.
  - **Regions**: flat atlas layout showing concentric regions from Deep Core to Outer Rim, numbered trade routes, outlying powers, and a coordinate grid (`src/render/regions.ts`).
  - **Color by** data views: divisions, species, languages, faith, factions, specialties, population, wealth, cost of living, staple crops, technology, distance from the capital, resources, ecology, and danger, with an automatic legend (`src/render/lenses.ts`).
  - Five **map styles** (Deep Space, Naval Chart, Parchment, Hologram, Clean Print) with customizable fonts, colors, and border weights (`src/render/mapStyle.ts`), preserved in PNG and SVG exports.

### Story Mode & Codex
- **Story Mode (`src/sim/story.ts`, `src/components/StoryPlayer.tsx`)**
  - Plays a guided camera recap across the key turning points of the galaxy or a single nation, with playback controls, keyboard stepping, and direct links to Codex entries.
- **Codex (`src/sim/codex.ts`, `src/components/Codex.tsx`)**
  - **Portraits (`src/render/portrait/`, `src/render/likeness.ts`, `src/state/portraits.ts`)**: detailed 2D drawings of species, rulers, dynasty members, and officials, built as SVG. Anatomy, lineage, age, and office determine the sitter; hair, skin, scales, feathers, stone, metal, and cloth are each drawn with their own texture and shading. Humans vary in skin, hair, and eye color by family, and women and men follow their names where the language marks them. Book exports include the portraits as images.
  - **Family Trees (`src/components/FamilyTree.tsx`)**: interactive genealogies for every ruling house, accessible from the Codex or nation pages.
  - Cross-linked reference covering every nation, ruler, ruling house, war, named ship, company, pirate crew, species, language, faith, crop, era, technology, crisis, wild region, notable world, federation, region, and star system.

### Star Systems & Planets
- **Days & Seasons (`src/sim/astronomy.ts`)**: computes day length, orbital period, axial tilt, eccentricity, moon orbits, and tides from stellar class and orbital geometry, modifying agriculture and energy output and generating local calendars for inhabited worlds.
- **Climate Change (`src/sim/climate.ts`)**: industrial activity warms planets over centuries, increasing storms and sea levels and shifting biomes until nations cap emissions.
- **Ecology & Agriculture (`src/sim/ecology.ts`)**: models native biochemistry, planetary food webs, staple crops, cross-world pest transmission, monoculture blights, native pathogens, and ecological collapse.
- **Planetary Details (`src/sim/worlds.ts`, `src/sim/features.ts`)**
  - **Features**: 65 planetary traits affecting output and surface rendering.
  - **Phenomena**: 17 active planetary events (supervolcanoes, ice ages, etc.) that modify outputs and leave lasting damage.
  - **Local Powers**: unions, crime syndicates, cults, and local factions that compete for planetary control and influence national politics.
  - **Mysteries** progress over multiple steps toward distinct outcomes; **Wildlife** can be hunted, domesticated, revered, or protected.
  - **Moons** can host mines, shipyards, prisons, monasteries, and hidden bases.
  - Colonized worlds maintain a local history and can earn reputations (e.g. national breadbasket). All details appear in **World Details** (`src/components/WorldPanel.tsx`), and features/phenomena can be edited manually.
- **Orbital Planet Rendering (`src/render/planetLook.ts`, `src/state/planet.worker.ts`)**
  - Planets in orbital view render as lit rotating globes with surface terrain, clouds, atmosphere, rings, and night lights. Textures render asynchronously in a background web worker.
- **Planet Surfaces (`src/sim/surface.ts`, `src/render/surfacePaint.ts`, `src/components/SurfaceView.tsx`)**
  - Zoom into any planet or moon as a 3D globe or flat map showing terrain, rivers, climate, ruins, infrastructure, and cities scaled by population and wealth (`src/render/settlements.ts`). Switch between terrain, temperature, elevation, and night-light layers, rename landmarks, and export to PNG.
  - Story scripts, Codex articles, and planet surfaces are deterministically derived on demand from the galaxy state, keeping seed generation reproducible and save files compact. Only custom landmark names are stored.
- **Specialized Worlds (`src/sim/specialties.ts`, `src/sim/specialize.ts`)**
  - Nations with at least four worlds specialize up to half of them across 20 designations (Agri, Mining, Reactor, Forge, Factory, Shipyard, Arsenal, Fortress, Penal, Market, Chancery, University, Hospital, Shrine, Pleasure, Garden, Memorial, Hive, plus Nexus and Brood worlds for Gestalts), with biome-specific names.
  - Selection responds to national resource deficits, ethics, and planetary suitability. Specializations boost primary output at the cost of secondary tradeoffs and influence fleets, combat, growth, research, factions, and faith.
  - Worlds advance through Young, Established, and Great tiers over centuries while risking strikes, blights, mutinies, depleted seams, and ecological degradation.
  - Specializations appear visually on surface maps and orbital globes (`src/render/workMarks.ts`).
- **City Maps (`src/render/cityPlan.ts`)**: procedural street layouts, districts, and landmarks derived from coastline, climate, demographics, faith, local powers, and history.
- **Stations & Moon Bases (`src/render/stationPlan.ts`)**: numbered deck plans by station and outpost type.
- **Ship Classes (`src/render/shipDesign.ts`, `src/render/shipForm.ts`, `src/render/shipArt.ts`)**: six hull designs per nation, shaped by its species: forked bows and engine pods, feathered wings, slabs of armor, floating shards, scutes and horns, or claws and membranes. Each nation has its own pattern, livery, and plating; technologies add weapons and shields. Pictures and deck maps are drawn from the same shape. Plans and ship diagrams export to PNG/SVG.
- **Battle Maps (`src/battle/`, `src/components/BattleDialog.tsx`)**: top-down maps on a square grid, generated from the galaxy's own data and painted pixel by pixel with heights, shadows, and lamplight.
  - **Places**: ship decks by class and building style, boarding actions, orbital stations, moon bases, crash sites, streets and squares, farms, spaceports, factories and other works, forts, caves, mines, vaults, ruins, asteroid fields, and open country for every biome that has solid ground.
  - **Layouts (`src/battle/roads.ts`, `src/battle/town.ts`, `src/battle/quarter.ts`, `src/battle/farm.ts`)**: streets, rivers, bridges, plots, and squares are laid out for each place, so no two towns, city districts, outposts, or farms share a plan. A layout with a room nobody can reach is laid out again.
  - **Floor Plans (`src/battle/plans.ts`, `src/battle/decks.ts`, `src/battle/stations.ts`, `src/battle/vaults.ts`)**: buildings, stations, and moon bases follow one of several plans (a straight or bent passage, a cross, a fork, a ring, a loop, a courtyard, or modules joined by tubes), with cut corners and slanted walls. Vaults are processions, crosses, spirals, cloisters, or warrens, and some hide a chamber. Each ship class has its own compartments, which every map of that class shares. Ruins may be one building, a temple, or several around a square; mines branch; and asteroid fields drift in bands, clouds, and arcs. Roads and entrances can be on any side.
  - **Rooms (`src/battle/layout.ts`, `src/battle/furnish.ts`, `src/battle/rooms.ts`)**: every ship has a bridge at the bow, engines at the stern, and berths, washrooms, a galley, a mess, a sick bay, life support, an airlock, and escape pods, and every station and base has its own list. Rooms that work together share a door, such as a galley and its mess. Inside, seats face their consoles, beds stand against walls, and a room too small for everything keeps what it is for.
  - **Furniture (`src/battle/assets.ts`, `src/battle/fitted.ts`, `src/battle/home.ts`)** suits the place: built-in metal and padding aboard ships, stations, and sealed shelters, grown furniture on living ships, wood in houses and taverns, and clay ovens and plank counters before industry.
  - **Open Country (`src/battle/country.ts`)**: camps, ambushes, landing sites, battlefields, digs, burial grounds, and nests are fitted to the land around them. The land comes first (a valley, shore, pass, chasm, hollow, or clearing), then the way through and its bridge or ford, then whatever happened there. Camps stand on level ground and differ by who made them, from patrols and traders to raiders and surveyors who never came back. Ambushers have cover and a clear view of the road, trenches face each other across broken ground, and nests differ by kind of creature.
  - **The Party's Ship (`src/battle/own.ts`, `src/battle/ownCrash.ts`, `src/components/ShipDialog.tsx`)**: upload the battle map of the party's own ship under *Game Master → Party*, and crash sites show that ship, with its own rooms, lying in the terrain.
    - **Files (`src/battle/ownPlan.ts`, `src/state/shipPicture.ts`)**: PNG, JPEG, or WebP pictures, or a Universal VTT file (`.dd2vtt`, `.uvtt`, `.df2vtt`). A Universal VTT file keeps its walls, doors, and lights in exports; a picture has no walls, so only the hull blocks movement. A ship can be up to 80 squares long and 56 wide.
    - **Outline (`src/battle/cutout.ts`)**: the ship is told apart from planets, nebulae, terrain, and hangar floors by color, surface detail, and edges, and engine flames are taken off. A slider and a brush correct the rest, which is most often needed for very dark ships and for pictures cropped right at the hull.
    - **Crash**: mostly whole, torn open, or broken in two, always square to the grid. Crash sites in the system the party is in show the party's ship by default; most others offer it under **Ship**.
    - **Privacy**: the map never leaves the browser except in galaxy files you save, and it is left out of player copies.
  - **World Features (`src/battle/world.ts`, `src/battle/wonders.ts`)**: every planetary feature, phenomenon, and scar has battle maps of its own, as do several mysteries and kinds of wildlife, from bottomless pits and floating islands to buried machines and drowned towns, with a camp, shrine, works, or guard post where people have reached them. The same details carry over to a world's other maps: sea and plant colors, haze, permanent dusk, auroras, ash, snow, cracks, crystals, and bones.
  - **Settlements (`src/battle/settlement.ts`, `src/battle/metropolis.ts`, `src/battle/home.ts`)**: population sets the size: outpost, village, town, city, or metropolis. The world sets how it is built: mud-brick walls and shade cloths in deserts, insulated houses and greenhouses in the cold, boardwalks in jungles, linked floats at sea, decks in the clouds of giants, and pressurized modules with airlocks and garden domes where the air is thin or deadly.
  - **Cities**: streets lined wall to wall under rooftops, with parks, canals, or cloud between the blocks. City-worlds have avenues over deep shafts, lower levels, rooftops, and vertical farms.
  - **Natives**: hut camps, walled towns, and brick cities, by their technological age, with nothing on them from a later one.
  - **Sources**: a world's biome, plants, water, air, prosperity, and local powers set the ground, furniture, and wear. Encounters and adventures add starting points for both sides, and battles from the Event Log can be fought on the spot.
  - **Politics and Trade (`src/battle/affairs.ts`, `src/battle/buildings.ts`)**: head offices and branches of each kind of company, embassies, summits, border posts and patrols on disputed worlds, safe houses and the targets of secret operations, the houses where hostages live, migrant quarters hung with their own colors, exiles' halls, refugee camps, pirate havens, and mutinies and shipyards of named warships.
  - **Where to open them**: **Game Master → Battle Maps** for any star, plus buttons on star systems, worlds, planet maps, city and deck plans, ship classes, wild regions, wars, encounters, adventures, companies, migrant communities, disputes, hostages, secret operations, and codex pages.
  - **Options**: day, dusk, or night; quiet, barricaded, or after a battle; and a new layout on request. The same place always gives the same map until then. Maps are derived on demand and are not saved with the galaxy.
  - **Painting (`src/battle/render.ts`, `src/state/battlePainter.ts`)** runs in up to four background workers, in tiles that meet exactly.
  - **Formats**: PNG, JPEG, print at one inch per square, **Foundry VTT**, and **Universal VTT** (`.dd2vtt`).
- **Foundry VTT Export (`src/battle/tabletop.ts`, `src/battle/barriers.ts`)**: a `.zip` with the picture, a `scene.json` for Foundry's *Import Data* (written for versions 12 to 14), and instructions.
  - Walls, hulls, and cave rock block sight, light, and movement; windows and railings block movement only; crags and large objects are seen over but not past. Doors open, and cells, vaults, and armories start locked. Hidden doors look like walls until the game master reveals them.
  - Lamps, reactors, and fires become colored lights, some of them animated. Darkness follows the time of day. By default the picture is evenly lit so that Foundry does the lighting; it can be painted in instead.
  - Numbered places become map notes. A square can stand for 5 ft, 1 m, 1.5 m, or 2 m.
- **3D Orbital System Viewer (`src/components/SystemModal.tsx`, `src/render/SystemCanvas3D.tsx`)**
  - Double-click any star system (or click *Open System Orbital View*) to inspect and edit planets, moons, stations, per-body ownership, and orbital harvesters in 3D.

### Background Simulation, Live Editor & Export
- **Web Worker Simulation (`src/state/sim.worker.ts`)**
  - Generation, regeneration, and `+100y` / `+500y` jumps run in a web worker with progress reporting and cancellation. Continuous **Run** executes on the main thread.
- **Reactive Editor & Exporters (`src/App.tsx`, `src/export/exporters.ts`)**
  - Paint territories, create nations, edit names/colors/emblems/notes, and toggle hyperlanes while trade convoys, fleet patrols, borders, and budgets recompute live.
  - Import/export `.json` saves, `.png` snapshots, and layered `.svg` vector maps (including cross-hatched shared systems and embedded emblems).

### Hyperlane Classes & Trade Routes
- Hyperlanes have four tiers: **Local**, **Collector**, **Arterial**, and **Hyperway** (`src/sim/roads.ts`). All lanes start as Local in Year 0.
- **Traffic-driven upgrades**: each epoch, freight, passenger travel, and naval movements route along shortest paths. Nations upgrade heavily used lanes within tech and budget limits, making them faster and attracting more traffic.
- **Systemic feedback**: higher-tier lanes expand trade range, boost industry, accelerate colonization, spread plagues and faiths, and channel invasions. Wars damage lanes and neglected corridors downgrade.
- Major hyperways are named and logged in **History** when established or disrupted.

### Map Editor
- **Create, move, edit, and delete** stars, planets, nations, and hyperlanes; paint territory with an adjustable brush (`src/edit/operations.ts`).
- **Custom markers and notes**, free-placed or attached to star systems.
- **Lock** stars or nations, then **regenerate unlocked** worlds, nations, and history around them (`src/edit/regenerate.ts`).
- **Custom star name lists**: import or paste name lists and optionally generate Markov-style similar names for remaining systems (`src/edit/names.ts`).
- **One-click resets** for generator parameters and map layers.
- **Undo/redo**, local browser autosave, and a saved-maps library (all data stays client-side unless exported).

### Alternate History (Branch & Compare)
- **Interventions (`src/sim/interventions.ts`)**: trigger a ruler change, war, peace treaty, technology grant, secession, Golden/Dark Age, plague, invasion, new faith, law reform, army mutiny, bankruptcy, exposed spy ring, or company failure at any year and resimulate forward.
- **Timeline Comparison (`src/sim/compare.ts`, `src/components/CompareDialog.tsx`)**: saves the original timeline automatically and displays both maps, territorial deltas, stats, and unique events side by side for any year.
- Interventions are encoded in share links. Maps with manual edits can only branch forward from the final year.

### Game Master & Campaign Tools
- **Adventures (`src/gm/hooks.ts`)**: procedural plot hooks derived from active wars, factions, laws, debts, faiths, ruined cities, notable people, mysteries, and wild regions, sorted by proximity to the party. Save, edit, or pin them as secret map markers.
- **Party Tracker (`src/gm/party.ts`)**: moves the party along hyperlanes, tracks travel days and session notes, and supports fog-of-war discovery filtering in Player View. It also holds the battle map of the party's ship, with **Crash Here** for the current system.
- **Battle Maps (`src/battle/subjects.ts`)**: every battle map of a star system in one list, from its towns and stations to its wilderness and world features.
- **Encounters (`src/gm/encounters.ts`)**: d20 encounter tables for any star system, hyperlane, nation, or wild region based on local actors and danger levels.
- **People (`src/gm/cast.ts`)**: editable mannerisms, goals, and secrets for rulers, top officials, local leaders, and notable people.
- **Travel Times**: calculates jump routes and durations by ship class with configurable galaxy scale, FTL speed, and hazard avoidance (`src/sim/routing.ts`).
- **Search (`src/sim/finder.ts`, `src/components/SearchDialog.tsx`)**: one box for stars, worlds, cities, nations, people, wars, ships, companies, faiths, markers, and events. It ignores accents, tolerates small typos, and finds former names.
- **Data Tables**: sortable, searchable tables for systems, nations, divisions, worlds, wars, treaties, secret operations, companies, migrants, pirates, armies, ships, species, houses, technologies, routes, wild space, and markers, with CSV export.
- **Printable System Sheets**: print-ready reference sheets per star system, with its cities, languages, faiths, and notable people.
- **Player View**: strips secret systems, secret markers, hidden moon bases, GM notes, adventures, NPC secrets, secret alliances, unexposed plots, pirates' paymasters, party journals, and the party's ship map on screen or in exported player JSON copies (`src/edit/playerView.ts`).
- **Share Links**: URL hash links reproduce unedited galaxies deterministically (`src/export/share.ts`); edited maps share via `.json` export.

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
    ECO -->|"Charters & Credit"| FIRM["Companies, Pirates & Migrants"]
    FIRM -->|"Trade, Loans & Money Sent Home"| ECO
    FIRM -->|"Shared Trade & Kinship"| DIPLO
    MIL -->|"Refugees & Stolen Warships"| FIRM
    CIV -->|"Offices & Territory"| OFF["Officials, Loyalty & Succession"]
    OFF -->|"Rebellions, Coups & Defections"| MIL
    OFF -->|"Governance"| ECO
    CIV -->|"Language & Customs"| SOC["Faith, Law, Factions & Notable People"]
    SOC -->|"Reform, Strikes & Crime"| OFF
    SOC -->|"Pilgrims, Credit & Schooling"| ECO
    SOC -->|"Causes for War"| MIL
    MIL -->|"Ruined Cities & Occupations"| SOC
    AST --> WILD["Wild Space (Nebulae, Nests, Pirates)"]
    WILD -->|"Lost Expeditions & Raids"| MIL
    CIV --> READ["History, Story & Codex"]
    MIL --> READ
    AST --> SURF["Orbital Globes & Surface Maps"]
    CIV -->|"Cities & Industry"| SURF
    SURF --> BATTLE["Battle Maps & Foundry VTT Export"]
    MIL -->|"Ships, Battles & Wreckage"| BATTLE
    GM["Game Master Tools & the Party's Ship"] --> BATTLE
    READ --> GM
    MAP -->|"Live Edits Recompute All"| ECO
```

For full subsystem breakdowns, causal loops, and the module-by-module dependency matrix, read **[FEATURES_MAP.md](FEATURES_MAP.md)**.

---

## Project Structure

```text
src/
├── sim/
│   ├── gravity.ts        # 3D N-body gravitational formation & galaxy shape presets
│   ├── hierarchy.ts      # Watertight 5-tier Voronoi spatial subdivision
│   ├── systems.ts        # Stars, planets, moons & hyperlane network generator
│   ├── reshape.ts        # Non-gravitational presets, custom drawn shapes & regional scopes
│   ├── beyond.ts         # Edge gateways for quadrant/sector maps & external inflows
│   ├── focus.ts          # Region isolation view for map, drawers, tables & exports
│   ├── interventions.ts  # Alternate-history timeline interventions
│   ├── compare.ts        # Side-by-side timeline comparison & diff metrics
│   ├── ownership.ts      # Multi-nation shared star system ownership & border shares
│   ├── politics.ts       # 6x3 ethics-aligned governments & -100..+100 bilateral diplomacy
│   ├── fleets.ts         # Physical military fleets, naval capacity & trade convoys
│   ├── economy.ts        # 6-resource economy, blockaded routing, local prices & itemized state upkeep
│   ├── distance.ts       # Hyperlane travel/communication delays, local autonomy & fleet supply
│   ├── finance.ts        # GDP, taxes, public debt, inflation, inequality, crashes & defaults
│   ├── goods.ts          # Regional goods, planetary deposits & trade effects
│   ├── causes.ts         # Causal links, event tracing & turning points
│   ├── motives.ts        # AI decision motives for wars, alliances, expeditions & politics
│   ├── astronomy.ts      # Day/year length, axial tilt, moon orbits, tides, seasons & calendars
│   ├── climate.ts        # Industrial planetary warming & climate modifiers
│   ├── ecology.ts        # Native biochemistry, food webs, diseases, staple crops, pests & blights
│   ├── history.ts        # Epoch simulation loop: setup, phase orchestration & advanceHistory
│   ├── epoch/            # Epoch simulation phases: emergence, expansion, neighbors, realm & unions
│   ├── util.ts           # Shared numeric, formatting & population utilities
│   ├── deepTime.ts       # Prehistory before Year 0: abiogenesis, sapience & precursors
│   ├── leaders.ts        # Rulers, traits, successions & coups
│   ├── dynasties.ts      # Ruling houses: births, marriages, heirs, feuds & claims
│   ├── species.ts        # Species appearance, origins, climates & custom species
│   ├── cultures.ts       # Historical Earth cultural templates (vocabulary, names, titles, customs)
│   ├── tongue.ts         # Phonology, lexicons, sound changes & procedural name generation
│   ├── etymology.ts      # Source language lookup & English glosses for generated names
│   ├── language.ts       # Language families, official/trade languages, customs & renamed stars
│   ├── religion.ts       # Faith doctrines, schisms, holy sites & pilgrimages
│   ├── figures.ts        # Notable historical figures, biographies & deeds
│   ├── law.ts            # Legal systems, social classes, crime & reform movements
│   ├── cities.ts         # City founding, renaming, sackings & reconstruction
│   ├── daily.ts          # Daily life, arts, cultural trends & festivals
│   ├── armies.ts         # Field armies & garrisons: raising, training, stationing & losses
│   ├── troops.ts         # Troop kinds, unit names, quality & what each kind of world does to a landing
│   ├── landings.ts       # Ground fights for each world & how they are told
│   ├── navy.ts           # Named warships: yards, crews, battle honors, mutinies & wrecks
│   ├── diplomacy.ts      # Embassies, pacts, border disputes, hostages & secret operations
│   ├── companies.ts      # Trading companies: charters, offices, loans & bankruptcies
│   ├── pirates.ts        # Pirate crews: captains, prizes, paymasters & pardons
│   ├── migrants.ts       # Migrant communities: remittances, kinship & expulsions
│   ├── campaigns.ts      # Sieges, occupations, peace terms & military campaigns
│   ├── warfare.ts        # War goals, allies, exhaustion, treaties & truces
│   ├── culture.ts        # Migration, speciation, faiths & unrest
│   ├── population.ts     # Demographics, jobs, education, migration, manpower & casualties
│   ├── administration.ts # Territorial divisions, offices & succession laws per government
│   ├── factions.ts       # Domestic factions: support, approval, strikes, purges & civil wars
│   ├── features.ts       # Catalog of planetary features, phenomena, local powers, mysteries, wildlife & moons
│   ├── specialties.ts    # Catalog of 20 world specializations, bonuses & tradeoffs
│   ├── specialize.ts     # Specialization assignment, tier progression & local crises
│   ├── worlds.ts         # Planetary events, local powers, mysteries, reputations & moons
│   ├── officials.ts      # Loyalty, relationships, rebellions, coups & defections of top officials
│   ├── wilds.ts          # Wild regions, clearing expeditions, raids & frontier regression
│   ├── roads.ts          # Hyperlane tiers, traffic flow & named major trade routes
│   ├── routing.ts        # Shortest-path routing & travel duration calculator
│   ├── technology.ts     # 70 technologies, AI research selection & systemic modifiers
│   ├── ages.ts           # Golden/Dark Ages, stagnation, alliance decay, famines & grouped events
│   ├── breakthroughs.ts  # Terraforming & planet-shattering technologies
│   ├── crises.ts         # Plagues, machine revolts & extragalactic invasions
│   ├── context.ts        # Shared per-epoch simulation state
│   ├── generator.ts      # Top-level galaxy orchestration & historical snapshot lookup
│   ├── narrative.ts      # Event formatting, battle logs & name utilities
│   ├── chronicle.ts      # Derived wars, major eras & fallen-empire summaries from the event log
│   ├── story.ts          # Story mode beats, chapters & captions
│   ├── finder.ts         # Search index & name matching for everything on the map
│   ├── codex.ts          # Cross-linked reference generator for all galaxy entities
│   ├── surface.ts        # Procedural terrain, climate, rivers, cities & landmarks per planet
│   ├── progress.ts       # Progress reporting helpers for async simulation jobs
│   ├── prng.ts           # Seeded PRNG & procedural name generators
│   └── *.test.ts         # Vitest unit & integration suites
├── edit/                 # Map editing mutations, custom name lists, locked regeneration & Player View
├── state/                # Undo/redo history, autosave, IndexedDB map library & web workers
│   ├── sim.worker.ts     # Background simulation worker (with simClient.ts & simJobs.ts)
│   ├── battle.worker.ts  # Paints battle maps in tiles (with battlePainter.ts)
│   ├── shipPicture.ts    # Opens uploaded ship maps & hands their pictures to the painters
│   └── planet.worker.ts  # Background orbital globe texture worker (with planetLooks.ts)
├── render/
│   ├── GalaxyCanvas.tsx  # 3D galaxy renderer, animated fleets/convoys & skybox
│   ├── empireBorders.ts  # Marching-squares borders, cross-hatching & mode-aware hit testing
│   ├── labelLayout.ts    # System-count label sizing & collision-free placement
│   ├── lenses.ts         # Data overlay views (divisions, species, faith, population, etc.)
│   ├── portrait/         # 2D portrait drawings (SVG): 9 body types, hair, markings & dress
│   ├── likeness.ts       # Portrait spec builder for rulers, dynasty members & officials
│   ├── frontMap.ts       # War frontline progression map renderer (SVG)
│   ├── familyTree.ts     # Dynasty family tree layout & renderer (SVG)
│   ├── bookMap.ts        # Political map snapshots for book exports
│   ├── drawWilds.ts      # Wild space outlines & labels
│   ├── regions.ts        # Concentric atlas regions, roads & coordinate grid
│   ├── drawRegions.ts    # Regions map mode renderer
│   ├── svgCanvas.ts      # Canvas-to-SVG rendering adapter
│   ├── mapStyle.ts       # Map style presets, fonts & custom palettes
│   ├── markers.ts        # Map marker icons (Canvas & SVG)
│   ├── emblem.ts         # Procedural nation emblem generator (Canvas & SVG)
│   ├── SystemCanvas3D.tsx# 3D orbital star system viewer
│   ├── planetLook.ts     # Lit rotating planet globes with clouds, atmosphere & rings
│   ├── surfacePaint.ts   # Planet globe & flat-map surface renderer
│   ├── worldMarks.ts     # Surface markers for wonders, phenomena, strongholds & wildlife
│   ├── workMarks.ts      # Surface visuals for specialized worlds (fields, foundries, docks)
│   ├── settlements.ts    # Procedural cities, roads, sites & night lights
│   ├── plan.ts           # Shared vector primitives, styles & export for floor/city plans
│   ├── cityPlan.ts       # Procedural city street & district map generator
│   ├── stationPlan.ts    # Orbital station & moon base deck plan generator
│   ├── shipDesign.ts     # Ship classes of a nation: names, sizes & armament
│   ├── shipForm.ts       # Shape of every ship, shared by its picture and its deck maps
│   └── shipArt.ts        # Detailed ship pictures
├── battle/
│   ├── subjects.ts       # Which battle maps each place, ship, encounter & battle has
│   ├── affairs.ts        # Maps of companies, embassies, disputes, plots, migrants & pirates
│   ├── common.ts         # What every subject shares: colors, sides & starting points
│   ├── buildings.ts      # Room lists of offices, embassies, shops & other buildings
│   ├── maps.ts           # Map kinds and the scenes they become
│   ├── setting.ts        # Colors, wear, light & terrain taken from the galaxy
│   ├── vessels.ts, decks.ts # Ships, boarding actions & crash sites; compartments by class
│   ├── stations.ts       # Orbital stations & moon bases
│   ├── vaults.ts         # Ancient vaults & hidden chambers
│   ├── plans.ts          # Floor plans: passages, rings, courtyards & modules
│   ├── spin.ts           # Quarter turns of a finished map
│   ├── world.ts          # What each world is known for, as places & as a mood
│   ├── wonders.ts        # Feature maps: chasms, crystal fields, monoliths, storms & more
│   ├── roads.ts          # Street networks, rivers & building plots
│   ├── town.ts, quarter.ts, farm.ts # Towns & market squares, city districts, farmsteads
│   ├── land.ts           # Works, ports, forts, caves, mines, ruins & asteroid fields
│   ├── country.ts        # Open country: camps, ambushes, landings, battlefields, digs & nests
│   ├── cutout.ts         # Separates an uploaded ship from its background & engine flames
│   ├── scene.ts          # What a finished map consists of
│   ├── own.ts, ownPlan.ts, ownCrash.ts # The party's uploaded ship: import, outline & crash
│   ├── settlement.ts     # Outposts, villages, floating towns & sealed habitats
│   ├── metropolis.ts     # City streets, squares, alleys, rooftops & lower levels
│   ├── garland.ts, trappings.ts # Hanging colors; flags, safes, showcases & barriers
│   ├── urban.ts, moor.ts # Towers, paving & signs; boats & kelp
│   ├── home.ts           # How people live on each kind of world, and what suits it
│   ├── nature.ts         # Plants, rocks & wreckage by biome
│   ├── site.ts           # Rooms, walls, doors & free squares while a map is laid out
│   ├── furnish.ts, layout.ts, rooms.ts # Furniture by a room's use, where it goes & which rooms belong together
│   ├── fitted.ts         # Built-in, grown & pre-industrial furniture
│   ├── stage.ts          # Barricades, battle damage, starting points & reachable rooms
│   ├── assets.ts         # Drawn objects, from bunks to reactors
│   ├── ground.ts, floors.ts, materials.ts, noise.ts # Terrain, floors & surface textures
│   ├── render.ts, tile.ts, light.ts # Tile painter, shapes, shadows & lamplight
│   ├── barriers.ts, outline.ts # Walls, windows, doors & rock as straight lines
│   └── tabletop.ts       # Foundry VTT & Universal VTT files
├── gm/
│   ├── hooks.ts          # Procedural adventure hooks derived from current galaxy state
│   ├── encounters.ts     # Context-aware d20 encounter tables
│   ├── cast.ts           # Editable NPC mannerisms, goals & secrets for key figures
│   └── party.ts          # Party position, travel log & fog-of-war discovery state
├── components/
│   ├── LeftSidebar.tsx   # Generator controls with (i) help, Layers, Editor & Atlas
│   ├── RightInspector.tsx# Context-sensitive inspector pane for active selection
│   ├── inspector/        # Selection inspectors: overview, system, nation, fleet, army, convoy, federation, core & region
│   ├── NationsDrawer.tsx # Filterable nations roster paired with the full nation view
│   ├── nation/           # Nation view tabs and inspector summary components
│   ├── ResourceLedger.tsx# Resource production/consumption tables, state upkeep & shipments
│   ├── FinancePanel.tsx  # National finance/trade panel & planetary economy view
│   ├── PopulationPanel.tsx# Age distribution, workforce, prosperity & population history
│   ├── FactionsPanel.tsx, SpecialtiesPanel.tsx # Domestic factions & specialized worlds of a nation
│   ├── AdministrationPanel.tsx# Divisions, officeholders & chain of command
│   ├── SkyPanel.tsx      # Planetary rotation, seasons, tides & local calendar panel
│   ├── EcologyPanel.tsx  # Planetary ecology, food web, staple crop & disease panel
│   ├── LanguagePanel.tsx # World and national language, etymology & customs panels
│   ├── FaithPanel.tsx, LawPanel.tsx, PeoplePanel.tsx, HabitsPanel.tsx # Faith doctrine, legal system, notable people & daily life panels
│   ├── Companies.tsx     # Company, pirate crew & migrant community cards
│   ├── ShipCards.tsx     # Named warships, battle honors & wrecks
│   ├── SearchDialog.tsx  # Search across the whole map
│   ├── FrontMap.tsx      # Interactive war frontline map & campaign summary
│   ├── BookDialog.tsx    # Book export subject, chapter selection & format controls
│   ├── NameNote.tsx      # Inline language source & English gloss badge
│   ├── WildPanel.tsx     # Wild space region details & settlement barriers
│   ├── StoryPlayer.tsx   # Story mode playback bar & captions
│   ├── FocusBar.tsx      # Region focus breadcrumb navigation
│   ├── ShapePainter.tsx  # Freehand galaxy shape canvas
│   ├── Codex.tsx         # Searchable cross-linked Codex browser
│   ├── Portrait.tsx      # Portrait drawn when it comes into view
│   ├── FamilyTree.tsx    # Interactive ruling house family tree viewer
│   ├── SpeciesDesigner.tsx # Custom species editor
│   ├── SurfaceView.tsx   # Interactive planet globe/flat map & landmark sidebar
│   ├── WorldPanel.tsx    # Planetary features, local powers, mysteries, wildlife & history
│   ├── BusyVeil.tsx      # Async progress & cancel overlay
│   ├── StylePanel.tsx    # Map style presets, fonts, colors & border controls
│   ├── ChronicleDrawer.tsx# History drawer: Prehistory, Major Eras, Wars & Event Log
│   ├── SystemModal.tsx   # 3D orbital system viewer & planet/station editor
│   ├── EditorPanels.tsx  # Star, nation, world, marker, name list & regeneration controls
│   ├── ChangeHistoryDialog.tsx, CompareDialog.tsx # Timeline branching & comparison
│   ├── PlanDialog.tsx    # Interactive city, station & moon base plan viewer
│   ├── ShipsPanel.tsx    # Nation ship class showcase & export dialog
│   ├── GarrisonCard.tsx  # Troops posted on a world or in a system
│   ├── GameMasterDialog.tsx # Adventures, party tracker, encounter tables & NPCs
│   ├── BattleDialog.tsx, BattleButton.tsx # Battle map viewer, options & export
│   ├── ShipDialog.tsx    # Upload of the party's ship: grid, outline & bow
│   ├── useModal.ts       # Shared modal Escape, Tab & focus management
│   ├── CrashScreen.tsx   # Error boundary with session reload & fresh-start fallback
│   ├── Tour.tsx          # First-visit interface walkthrough
│   ├── TablesDialog.tsx  # Sortable/searchable data tables & CSV export
│   ├── SystemSheet.tsx   # Printable single-page star system sheet
│   ├── RoutePanel.tsx    # Hyperlane route & travel-time calculator
│   └── MapsDialog.tsx    # Saved maps library, share links & file import/export
├── export/
│   ├── book.ts           # Book export pipeline: chapters, printable HTML & Markdown
│   ├── share.ts          # Seed-based URL hash sharing
│   ├── zip.ts            # Minimal zip writer for Foundry VTT packages
│   └── exporters.ts      # JSON save/load, PNG export & layered SVG export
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
