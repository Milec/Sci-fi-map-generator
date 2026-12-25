# Aether — Features & Systems Feedback Map

This document maps every simulation, rendering, and editing subsystem in **Aether** and shows **how each system feeds into and constrains the others**.

---

## 1. Master Systems Architecture & Feedback Loop

```mermaid
flowchart TD
    subgraph GEN["1. Galaxy Generation & Astrophysics"]
        GRAV["Gravity Vector N-Body Sim — (src/sim/gravity.ts)"]
        SHAPE["Shapes, Drawings & Scope — (src/sim/reshape.ts)"]
        HIER["5-Tier Spatial Hierarchy — (src/sim/hierarchy.ts)"]
        SYS["Stars, Stellaris Planets & Moons — (src/sim/systems.ts)"]
        LANES["Hyperlane Network & Density — (src/sim/systems.ts)"]
    end

    subgraph CIV["2. Civilizations, Governments & Politics"]
        LIFE["Deep Time: Life, Sapience & Precursors — (src/sim/deepTime.ts)"]
        RULERS["Rulers & Successions — (src/sim/leaders.ts)"]
        CULTURE["Migration, New Species & Faiths — (src/sim/culture.ts)"]
        POP["Population: Ages, Work, Migration & Manpower — (src/sim/population.ts)"]
        TECH["70 Technologies in 7 Fields — (src/sim/technology.ts, breakthroughs.ts)"]
        GOV["6x3 Ethics-Aligned Governments — (src/sim/politics.ts)"]
        DIPLO["Bilateral Relations (-100..+100) — (src/sim/politics.ts)"]
        ADMIN["Territorial Divisions & Offices — (src/sim/administration.ts)"]
        FACTIONS["Factions: Followers, Grievances & Power — (src/sim/factions.ts)"]
        SPECIAL["Specialized Worlds — (src/sim/specialize.ts, src/sim/specialties.ts)"]
        WORLDS["Worlds: Features, Phenomena & Local Powers — (src/sim/worlds.ts, src/sim/features.ts)"]
        OFFICIALS["Officials: Loyalty, Ties & Ambition — (src/sim/officials.ts)"]
        UNIONS["Vassals, Overlords & Federations — (src/sim/history.ts)"]
    end

    subgraph ECON["3. Economy, Trade & Physical Logistics"]
        PROD["Planetary & Orbital Extraction — (src/sim/economy.ts)"]
        TRADE["Hyperlane Trade & Blockades — (src/sim/economy.ts)"]
        CONVOYS["Physical Trade Convoys — (src/sim/fleets.ts)"]
        UPKEEP["Itemized State Upkeep & Budgets — (src/sim/economy.ts)"]
    end

    subgraph MIL["4. Physical Fleets & Warfare"]
        FLEETS["Physical Military Fleets & Naval Cap — (src/sim/fleets.ts)"]
        WARS["Wars, Treaties, Shared Systems & Subjugation — (src/sim/warfare.ts, history.ts)"]
        CRISES["Plagues, Machine Revolts & Swarms — (src/sim/crises.ts)"]
        WILDS["Wild Space: Nebulae, Dead Zones, Nests, Guardians & Pirates — (src/sim/wilds.ts)"]
    end

    subgraph UI["5. 3D Map, Modes, Inspectors & Live Editor"]
        BORDERS["Organic & Cross-Hatched Borders — (src/render/empireBorders.ts)"]
        CANVAS["3D Galaxy & Orbital Viewers — (src/render/GalaxyCanvas.tsx)"]
        EDITOR["Live Map Editor & Timeline — (src/App.tsx)"]
    end

    subgraph READ["6. Reading & Exploring (derived when opened, never stored)"]
        CHRON["Chronicle: Eras & Named Wars — (src/sim/chronicle.ts)"]
        STORY["Story Mode — (src/sim/story.ts)"]
        CODEX["Codex — (src/sim/codex.ts)"]
        SURFACE["Planet Surfaces & Cities — (src/sim/surface.ts, src/render/settlements.ts)"]
        ORBIT["Planets from Orbit — (src/render/planetLook.ts)"]
    end

    %% Generation feeds
    GRAV -->|"3D star positions & core clearance"| SHAPE
    SHAPE --> HIER
    GRAV -->|"Formation replay frames & vectors"| CANVAS
    HIER -->|"Quadrants, Sectors, Sub-Sectors"| SYS
    SYS -->|"Habitable worlds & deposit capacities"| LIFE
    SYS -->|"Resource capacities (Food/Ore/Energy)"| PROD
    SYS -->|"Star positions"| LANES

    %% Hyperlanes feed everything
    LANES -->|"Expansion paths & border contacts"| WARS
    LANES -->|"Shared frontier crossings"| DIPLO
    LANES -->|"Safe un-blockaded BFS paths"| TRADE
    LANES -->|"Patrol & strike corridors"| FLEETS

    %% Civilizations & politics feeds
    LIFE -->|"Species traits, ethics & homeworlds"| GOV
    GOV -->|"Border tension mult & sprawl factor"| DIPLO
    GOV -->|"Sprawl overhead & Gestalt rules"| UPKEEP
    GOV -->|"Heraldic styling"| CANVAS

    %% Diplomacy & Unions feeds
    DIPLO -->|"Rivals blockade transit lanes"| TRADE
    DIPLO -->|"Opinion, tension & fear trigger wars"| WARS
    DIPLO -->|"Alliances & common threats form blocs"| UNIONS
    UNIONS -->|"Collective defense deterrence"| WARS
    UNIONS -->|"Vassal tribute & overlord subsidies"| UPKEEP
    UNIONS -->|"Union bond opinion & loyalty"| DIPLO

    %% Economy, Convoys, Fleets & Upkeep feedback loop
    PROD -->|"Surpluses & deficits"| TRADE
    TRADE -->|"Inter-empire trade volume (+opinion)"| DIPLO
    TRADE -->|"Spawns freighters per route"| CONVOYS
    CONVOYS -->|"Fuel (Energy) & hull (Alloy) upkeep"| UPKEEP
    PROD -->|"Alloys, Energy & Munitions output"| FLEETS
    FLEETS -->|"Hull upkeep & over-cap surcharges"| UPKEEP
    UPKEEP -->|"Fleet maint ratio & deficit downsizing"| FLEETS
    UPKEEP -->|"Stability, munitions readiness & tech pace"| WARS
    PROD -->|"Hard food cap & famines"| LIFE

    %% Population
    POP -->|"Workers staff farms, mines & factories"| PROD
    POP -->|"Recruits & reserves set naval capacity"| FLEETS
    POP -->|"Education & scholars speed research"| TECH
    POP -->|"Migrants bring species & skills"| CULTURE
    PROD -->|"Food & goods drive births & prosperity"| POP
    WARS -->|"Casualties & refugees"| POP
    CRISES -->|"Plague deaths"| POP

    %% Rulers, culture, technology & crises
    LIFE -->|"Species & first flight dates"| CULTURE
    RULERS -->|"Traits shape war, unrest & research"| WARS
    RULERS -->|"Disputed successions split nations"| WARS
    CULTURE -->|"Shared faith & kinship (+/- opinion)"| DIPLO
    CULTURE -->|"Foreign rule & dissent raise unrest"| UPKEEP
    TECH -->|"Output, savings on upkeep & governing"| PROD
    TECH -->|"Attack, defense, naval capacity & crews saved"| FLEETS
    TECH -->|"Births, schooling, room & longer lives"| POP
    TECH -->|"Tolerance of other peoples & faiths"| CULTURE
    TECH -->|"Loyalty"| OFFICIALS
    TECH -->|"Opinion of other nations"| DIPLO
    TECH -->|"Safer expeditions"| WILDS
    TECH -->|"Reshaped worlds"| SYS
    WARS -->|"Stolen & captured technologies"| TECH
    TECH -->|"Synthetic minds can revolt"| CRISES
    CRISES -->|"Coalitions & armistices"| WARS
    CRISES -->|"Plagues follow migration & trade"| CULTURE

    %% Territory, officials & wild space
    FACTIONS -->|"Members' loyalty"| OFFICIALS
    WORLDS -->|"Unions, cults & unrest"| FACTIONS
    WORLDS -->|"Yields"| PROD
    PROD -->|"Shortages"| SPECIAL
    SPECIAL -->|"Specialized output"| PROD
    SPECIAL -->|"Support & strikes"| FACTIONS
    SPECIAL -->|"Fields, forges & docks"| SURFACE
    WORLDS -->|"Looks & landmarks"| SURFACE
    GOV -->|"Rule for dividing land & succession laws"| ADMIN
    LANES -->|"Junctions & branches shape divisions"| ADMIN
    ADMIN -->|"Holders of the largest divisions"| OFFICIALS
    RULERS -->|"Kinship, dismissals & appointments"| OFFICIALS
    OFFICIALS -->|"Usurpers & elected successors"| RULERS
    OFFICIALS -->|"Rebellions & defections"| WARS
    OFFICIALS -->|"Able or corrupt governance"| PROD
    SYS -->|"Star positions, nebulae & deadly stars"| WILDS
    WILDS -->|"Barriers to settlement, lost expeditions & raids"| WARS
    WILDS -->|"Rewards of tamed regions"| PROD
    WARS -->|"Failed frontiers go wild again"| WILDS

    %% Warfare feedback loop
    WARS -->|"Conquests, shared systems & vassalage"| PROD
    WARS -->|"War grievances & expansion fear"| DIPLO
    WARS -->|"Combat casualties & engagement stance"| FLEETS
    WARS -->|"Subjugation & independence wars"| UNIONS

    %% Rendering & Live Editor loop
    WARS -->|"Single & shared system holdings"| BORDERS
    UNIONS -->|"Federation & Overlord bloc polygons"| BORDERS
    BORDERS -->|"Political & Unions map modes"| CANVAS
    FLEETS -->|"Animated 3D warships & routes"| CANVAS
    CONVOYS -->|"Animated 3D freighters & wakes"| CANVAS
    EDITOR -->|"Paint territory, edit lanes, build rigs"| PROD
    EDITOR -->|"Advance history (+100y / +500y / Live)"| WARS
    ADMIN -->|"Divisions view"| CANVAS
    WILDS -->|"Dotted outlines & names"| CANVAS

    %% Reading & exploring
    WARS -->|"Event log & snapshots"| CHRON
    CHRON -->|"Turning points"| STORY
    CHRON -->|"Wars, eras & epitaphs"| CODEX
    STORY -->|"Camera flights & years"| CANVAS
    SYS -->|"Biome, water, heat & deposits"| SURFACE
    POP -->|"City size, wealth & jobs"| SURFACE
    SURFACE -->|"Terrain, clouds & city lights"| ORBIT
```

---

## 2. Core Gameplay & Simulation Feedback Loops

### A. Economic, Trade Convoy & State Upkeep Loop

Nations cannot snowball infinite surpluses because every star system, colony, orbital station, trade convoy, and military warship draws real resources every epoch.

```mermaid
flowchart LR
    HAB["Habitable Worlds — (Food, Ore, Energy, Pop)"] --> MFG["Planetary Industry — (Alloys, Consumer Goods, Munitions)"]
    UNINHAB["Uninhabitable Bodies + Moons — (Require MiningHub / EnergyHarvester)"] --> MFG
    MFG --> ROUTES["Hyperlane Trade Routing — (Blocked by Hostile Rivals)"]
    ROUTES --> TF["Physical Trade Convoys — (Freighters, Cargo, Hops)"]
    TF -->|"Fuel Energy + Hull Alloys"| SINK["Itemized National Upkeep"]
    ST["Orbital Stations & Wonders — (Starports, Citadels, Gates, Swarms)"] -->|"Station Upkeep"| SINK
    SPRAWL["Empire Sprawl & Bureaucracy — (Logarithmic Scaling + Gov Sub-Type)"] -->|"Admin & Garrison Upkeep"| SINK
    VASSAL["Vassal Treaties — (Tributary / Subsidiary / Satrapy / March)"] -->|"Tribute or Subsidy"| SINK
    MILF["Physical Military Fleets — (Hull Classes + Naval Cap Surcharge)"] -->|"Alloys, Energy, Munitions"| SINK
    SINK --> BUDGET["Fiscal Health & Net Balance — (Surplus / Balanced / Strained / Deficit)"]
    BUDGET -->|"Deficit cuts stability & tech"| STAB["Stability & Readiness"]
    BUDGET -->|"Maint < 88% scraps ships"| MILF
    ROUTES -->|"Hard Food Cap (Ecumenopolis / Famine)"| HAB
```

### B. Military Fleets, Naval Capacity & Warfare Loop

Military power is no longer an abstract number: `empire.fleetPower` is strictly the sum of physical warships built and sustained by industry.

```mermaid
flowchart LR
    IND["Alloy, Energy & Munitions Output"] --> BUILD["Shipyard Commissioning — (Corvettes -> Battleships by Tech)"]
    INFRA["Starports, Citadels, Systems & Pop"] --> CAP["Naval Capacity"]
    BUILD --> FLEETS["Physical Military Fleets — (CapitalGuard, StrikeForce, Patrol, Escort)"]
    CAP -->|"Exceeding Cap multiplies upkeep"| COST["Fleet Upkeep Drain"]
    FLEETS --> COST
    COST -->|"Maint Ratio & Munitions Supply"| COMBAT["Effective Combat Power"]
    BLOC["Federation & Overlord Deterrence"] --> COMBAT
    COMBAT --> BATTLE["Frontier Battles & Sieges"]
    BATTLE -->|"Ship Casualties"| FLEETS
    BATTLE -->|"Annexation / Contested Shared System"| TERR["Territory & Cross-Hatched Borders"]
    BATTLE -->|"Decisive Victory on Smaller State"| SUBJ["Vassal Subjugation"]
    TERR -->|"Expansion Threat & War Grievances"| DIPLO["Bilateral Relations"]
```

### C. Diplomacy (`-100..+100`), Border Tension & Unions Loop

Diplomatic outcomes emerge organically from geography, ideology, commerce, and military threat rather than random flips.

```mermaid
flowchart TD
    GEO["Shared Hyperlanes & Contested Systems"] -->|"Border Contacts x Gov Aggression"| BT["Border Tension (-)"]
    ETH["Species Ethics & 6x3 Governments"] -->|"Aligned vs Opposing"| ID["Ideology (+/-)"]
    CONQ["Recent Conquests & Power Gap"] -->|"Neighbor Alarm"| FEAR["Expansion Fear (-)"]
    COMM["Inter-Empire Trade Convoys"] -->|"Commerce Goodwill"| TR["Trade Bonus (+)"]
    HIST["Treaties vs Wars/Secessions"] -->|"Memory Decay"| MEM["Trust (+) / War Grievances (-)"]
    BLOC["Same Federation or Overlord/Vassal"] -->|"Bloc Solidarity"| UB["Union Bond (+)"]

    BT --> OP["Bilateral Opinion (-100 to +100) & 10 Stances"]
    ID --> OP
    FEAR --> OP
    TR --> OP
    MEM --> OP
    UB --> OP

    OP -->|"Opinion <= -35"| RIV["Rivalry -> Trade Blockade & War"]
    OP -->|"High Threat + Power Gap"| VASS["Diplomatic Vassalization"]
    OP -->|"Warm Opinion or Shared Feared Rival"| FED["Federation Founding & Accession"]
    OP -->|"Low Subject Loyalty"| REB["Vassal Independence War"]
    FED --> UMAP["Unions Map Mode (Merged Bloc Borders & Cohesion)"]
    VASS --> UMAP
```

### D. Territory, Officials & Rebellion Loop

Every nation has to be governed by someone, and those people have interests of their own. Only the holders of the largest divisions act; lower offices have names and succession laws. Hive and machine minds have no scheming officials, though their divisions can still break away.

```mermaid
flowchart LR
    GOV["Government Sub-Type (18)"] --> DIV["Divisions — (Sectors, Fleet Bases, Holy Sites, Trade Zones, ...)"]
    DIV --> LAW["Succession Law (11 kinds) — (Inheritance, Election, Seniority, Purchase, ...)"]
    LAW --> OFF["Top Officials — (Character, Loyalty, Kin, Friends, Rivals)"]
    OFF -->|"Able or corrupt"| OUT["Output & Unrest"]
    OFF -->|"Disloyal, with friends"| REB["Rebellion: a New Nation"]
    OFF -->|"Ambitious"| USURP["Coup or Election to the Throne"]
    OFF -->|"Losing a war"| DEFECT["Defection with the Territory"]
    USURP --> RULER["New Ruler"]
    RULER -->|"Dismissals & appointments"| OFF
    REB --> BORD["Borders Change"]
    DEFECT --> BORD
    BORD --> DIV
```

### E. Technology Loop

What a nation studies depends on its circumstances, and what it learns changes them. Eight technologies come as four pairs in which a nation can only ever take one.

```mermaid
flowchart LR
    LVL["Tech Level — (Schools, Scholars, Stability)"] --> PICK["Next Technology"]
    ETH["Ethics: Favored & Refused"] --> PICK
    NEED["Shortages, Debt, Unrest, War, Plague"] --> PICK
    ALLY["Allies Who Know It"] --> PICK
    PICK --> KNOW["Known Technologies"]
    SPY["Deep Cover Spies"] -->|"Stolen"| KNOW
    CAP["Captured Capitals"] -->|"Captured"| KNOW
    KNOW --> FX["Economy, Fleets, People, Loyalty, Diplomacy"]
    FX --> NEED
    KNOW --> MAPS["Reshaped & Shattered Worlds"]
    KNOW --> RISK["Machine Revolts"]
    LVL -->|"The higher, the likelier"| DARK["Dark Ages — (src/sim/ages.ts)"]
    DARK -->|"Forgotten"| KNOW
    DARK -->|"Unrest & breakaways"| NEED
    GOLD["Golden Ages"] -->|"Faster research"| LVL
    SPY -->|"When discovered"| GRUDGE["Grievances"]
```

### F. Wild Space Loop

Wild regions keep part of the galaxy unclaimed. The **Wild Space** slider sets roughly how much; at 0% there is none.

```mermaid
flowchart LR
    LAY["Regions Laid Down before Year 0 — (Nebulae, Dead Zones, Nests, Guardians)"] --> BAR["Barrier to Settlers"]
    BAR --> EXP["Expeditions"]
    EXP -->|"Lost"| BAR
    EXP -->|"Succeeds"| TAME["Region Opens, with a Reward"]
    TAME --> SETTLE["Nations Settle It"]
    SETTLE -->|"Frontier fails"| BAR
    PIR["Pirate Havens"] -->|"Raids"| ECO["National Economies"]
    BAR --> PIR
    ECO --> EXP
```

### G. From Simulation to Story

Nothing here changes what a seed produces. It is all worked out from the finished galaxy when opened, so saved maps from older versions have it too. Only what someone writes is stored: names of places, kept adventures, changed characters, and the party's journey.

```mermaid
flowchart LR
    LOG["Event Log & Snapshots"] --> CH["Chronicle: Eras, Named Wars, Fallen Empires"]
    CH --> ST["Story Mode: Scenes, Captions & Camera Flights"]
    CH --> CX["Codex: Linked Pages"]
    ST -->|"Opens the page behind a scene"| CX
    PL["Planet: Biome, Water, Heat, People & Industry"] --> SU["Surface: Land, Rivers, Climate, Cities & Sites"]
    SU --> MAPV["Planet Map: Globe or Flat"]
    SU -->|"Second web worker"| ORB["Turning Globes in the Orbital View"]
    ORB -->|"Zoom all the way in"| MAPV
    MAPV --> CITY["City Maps"]
    PW["Local Powers, Faiths, Peoples & Past Events"] --> CITY
    TEC["Species & Technologies"] --> SHIP["Ship Classes & Station Plans"]
    NOW["Wars, Officials, Factions, Wild Regions, Mysteries & Trade"] --> GM["Game Master: Adventures, Encounters & Characters"]
    PW --> GM
    SHIP -->|"Names the ships met on the way"| GM
    GM --> PAR["Party: Journey, Days & Discovered Stars"]
    PAR -->|"Hides the undiscovered"| PV["Player View & Copy"]
```

### H. Specialized Worlds Loop

```mermaid
flowchart LR
    NEED["What the Nation Is Short Of"] --> PICK["A World Is Given One Task"]
    WHO["Values, Government, Wars & Borders"] --> PICK
    LAND["Climate, Deposits, Ports & Faith"] --> PICK
    PICK --> YOUNG["Young World"] -->|"About 175 years"| SET["Established World"] -->|"About 750 years"| GREAT["Great World"]
    SET --> GIVES["Output, Fleets, Defense, Research & Births"]
    GREAT --> GIVES
    GIVES --> NEED
    SET --> BAD["Strikes, Blights, Mutinies & Collapses"]
    GREAT --> BAD
    BAD -->|"Unrest & shortages"| NEED
    BAD -->|"Sometimes for good"| END["Task Abandoned"]
    GREAT -->|"Mined out or choked in smoke"| LAND
    WAR["Conquest"] -->|"One step back, or closed"| YOUNG
```

### I. Live Editor & Timeline Reactivity Loop

Every manual edit propagates immediately through the real simulation pipelines without regenerating the galaxy. Generating, regenerating, and jumping ahead by 100 or 500 years run in a web worker; edits and continuous **Run** work on the page itself.

```mermaid
flowchart LR
    EDIT["User Map / System Edits (Paint System, Planet/Station Owner, Build Harvester, Toggle Hyperlane)"] --> RECOMP["recomputeLiveEconomy()"]
    RECOMP --> LANES["Rebuild Hyperlane Adjacency"]
    LANES --> ECO1["Re-route Trade & Recalculate Extraction"]
    ECO1 --> FLEETSYNC["Reconcile Physical Fleets & Patrol Routes"]
    FLEETSYNC --> ECO2["Recompute Itemized Upkeep & Budgets"]
    ECO2 --> REDRAW["Live Canvas, Cross-Hatched Borders, Convoys, Fleets & Inspectors Update"]
```

---

## 3. Feature-by-Feature System Feed Matrix

| Subsystem | Source Module | Primary Inputs | Outputs & Downstream Consumers |
| --- | --- | --- | --- |
| **Gravity Formation** | [`src/sim/gravity.ts`](src/sim/gravity.ts) | `preset`, `coreMass`, `darkMatterHalo`, `armCount`, `armStrength`, `clumpingGravity` | 3D star coordinates, galactic core clearance, formation replay frames, gravity vector field → `hierarchy.ts`, `GalaxyCanvas.tsx` |
| **Shapes & Scope** | [`src/sim/reshape.ts`](src/sim/reshape.ts) | Gravity result, `preset`, `shape`, `scope` | Star, dust, and core positions for the other shapes, drawn shapes, and quadrant or sector maps → `hierarchy.ts` |
| **Beyond the Map** | [`src/sim/beyond.ts`](src/sim/beyond.ts) | Gateways at the edge of a quadrant or sector map | Outside trade, technology, refugees, raids → `economy.ts`, `population.ts`, `technology.ts`, `crises.ts` |
| **5-Tier Spatial Hierarchy** | [`src/sim/hierarchy.ts`](src/sim/hierarchy.ts) | Gravity-simulated star positions, subdivision counts | Watertight `Quadrant → SuperSector → Sector → SubSector` Voronoi polygons & centroids → `systems.ts`, `GalaxyCanvas.tsx`, `LeftSidebar.tsx` |
| **Stars, Planets & Hyperlanes** | [`src/sim/systems.ts`](src/sim/systems.ts) | Hierarchy regions, `seed`, `hyperlaneDensity` | Spectral classes, Stellaris-classified planets, moons, deposit capacities, 100%-connected hyperlane graph → `economy.ts`, `history.ts`, `fleets.ts`, `politics.ts` |
| **Shared Multi-Nation Ownership** | [`src/sim/ownership.ts`](src/sim/ownership.ts) | Per-planet colonies & per-station owners inside each system | Primary controller, co-owner lists, proportional border shares → `empireBorders.ts`, `history.ts`, `RightInspector.tsx`, `SystemModal.tsx` |
| **6×3 Governments & Diplomacy** | [`src/sim/politics.ts`](src/sim/politics.ts) | Species ethics/archetype/traits, hyperlane borders, trade volume, conquests, war grievances, unions | 18 government sub-types, `internalDivisionStyle`, `-100..+100` opinions, 10 stances, vassal loyalty → `history.ts`, `economy.ts`, `emblem.ts`, `RightInspector.tsx`, `NationsDrawer.tsx` |
| **6-Resource Economy & Upkeep** | [`src/sim/economy.ts`](src/sim/economy.ts) | Planet/moon capacities, orbital harvesters, hyperlanes, rivalries, physical fleets, stations, vassal treaties, government sprawl | Capacity-bounded extraction/manufacturing, blockade-respecting `TradeRoute`s, hard food pop caps/famines, itemized `EmpireUpkeepBreakdown`, `fiscalHealth`, `stability`, `munitionsRatio` → `fleets.ts`, `history.ts`, UI |
| **Physical Military & Trade Fleets** | [`src/sim/fleets.ts`](src/sim/fleets.ts) | Hyperlane adjacency, trade routes, national Alloy/Energy/Munitions output, naval capacity, combat casualties, battlefronts | Named `MilitaryFleet` task forces (4 hull classes, patrol/strike routes, upkeep) & `TradeFleet` convoys (freighters, cargo, fuel/hull upkeep) → `economy.ts`, `history.ts`, `GalaxyCanvas.tsx`, `RightInspector.tsx` |
| **History & Era Simulation** | [`src/sim/history.ts`](src/sim/history.ts) | `historyYears`, `lifeProbability`, `aggressionFactor`, `consolidationFactor`, `powerImbalance`, all sim engines | Colonization from Year 0 (first starflight), orbital rigs, Ecumenopoleis, wars, shared-system sieges, subjugation, federations, schisms, fallen empires, epoch snapshots & chronicle → `generator.ts`, `App.tsx`, `ChronicleDrawer.tsx` |
| **Deep Time** | [`src/sim/deepTime.ts`](src/sim/deepTime.ts) | Star ages, biomes, `lifeProbability` | Dated origins of life and sapience, precursors, first-flight dates → `history.ts`, `ChronicleDrawer.tsx` |
| **Population** | [`src/sim/population.ts`](src/sim/population.ts) | Food, consumer goods, habitability, technology, wars | Age groups, jobs, unemployment, education, prosperity, migration, manpower → `economy.ts`, `fleets.ts`, `history.ts`, `PopulationPanel.tsx` |
| **Rulers, Culture, Technology & Crises** | [`leaders.ts`](src/sim/leaders.ts), [`warfare.ts`](src/sim/warfare.ts), [`culture.ts`](src/sim/culture.ts), [`technology.ts`](src/sim/technology.ts), [`breakthroughs.ts`](src/sim/breakthroughs.ts), [`ages.ts`](src/sim/ages.ts), [`crises.ts`](src/sim/crises.ts) | History state for the current step, `crisisFactor` | Rulers, wars and treaties, population mixes, faiths, technologies, galaxy-wide threats → `chronicle.ts`, `NationLife.tsx` |
| **Administration** | [`src/sim/administration.ts`](src/sim/administration.ts) | Government sub-type, borders, lanes, populations, faiths, fleet bases | Divisions, officeholders at every level, succession laws → `officials.ts`, `history.ts`, `lenses.ts`, `AdministrationPanel.tsx`, `SystemModal.tsx`, `SystemSheet.tsx`, `tables.ts`, `exporters.ts` |
| **Factions** | [`src/sim/factions.ts`](src/sim/factions.ts) | Living conditions, faiths, wars, rulers, values, officials | Support, approval, party in power, lost stability, strikes, bans, coups, civil wars → `officials.ts`, `leaders.ts`, `economy.ts`, `FactionsPanel.tsx`, `lenses.ts` |
| **Specialized Worlds** | [`src/sim/specialties.ts`](src/sim/specialties.ts), [`src/sim/specialize.ts`](src/sim/specialize.ts), [`src/render/workMarks.ts`](src/render/workMarks.ts) | Shortages, values, wars, borders, climate, deposits, ports, faiths | Output, jobs, naval capacity, defense, births, government cost, support for factions, local powers, climate damage → `economy.ts`, `population.ts`, `fleets.ts`, `officials.ts`, `factions.ts`, `culture.ts`, `surface.ts`, `SpecialtiesPanel.tsx`, `lenses.ts` |
| **World Character** | [`src/sim/worlds.ts`](src/sim/worlds.ts), [`src/sim/features.ts`](src/sim/features.ts), [`src/render/worldMarks.ts`](src/render/worldMarks.ts) | Biome, people, conquest, crises, faiths, moons | Features, phenomena, scars, local powers, mysteries, wildlife, moon uses, reputations and timelines → `economy.ts`, `population.ts`, `factions.ts`, `history.ts`, `surface.ts` |
| **Officials** | [`src/sim/officials.ts`](src/sim/officials.ts) | Largest divisions, rulers, faiths, open wars | Loyalty, ties, governance, rebellions, usurpers, defections → `history.ts`, `leaders.ts`, `AdministrationPanel.tsx` |
| **Wild Space** | [`src/sim/wilds.ts`](src/sim/wilds.ts) | `wildSpace`, nebulae, star types, expeditions, failed frontiers | Wild regions by year, raids, rewards → `history.ts`, `routing.ts`, `lenses.ts`, `drawWilds.ts`, `story.ts`, `codex.ts`, `WildPanel.tsx`, `tables.ts` |
| **Chronicle & Wording** | [`src/sim/chronicle.ts`](src/sim/chronicle.ts), [`src/sim/narrative.ts`](src/sim/narrative.ts) | Event log, timeline snapshots | Named wars, major eras, fallen-empire epitaphs, event descriptions → `story.ts`, `codex.ts`, `ChronicleDrawer.tsx`, `NationsDrawer.tsx`, `RightInspector.tsx` |
| **Story Mode & Codex** | [`src/sim/story.ts`](src/sim/story.ts), [`src/sim/codex.ts`](src/sim/codex.ts) | Chronicle, rulers, species, faiths, wild regions | Scenes with captions, linked pages → `StoryPlayer.tsx`, `Codex.tsx`, camera flights in `GalaxyCanvas.tsx` |
| **Focus** | [`src/sim/focus.ts`](src/sim/focus.ts) | A region of any level | A cut-down galaxy for the map, lists, tables, story, and exports → `App.tsx`, `FocusBar.tsx`. Edits still go to the whole galaxy |
| **Change History** | [`src/sim/interventions.ts`](src/sim/interventions.ts), [`src/sim/compare.ts`](src/sim/compare.ts) | A year, a nation, and what should happen | Applied at the start of that epoch in `history.ts`, which then runs on from there → `ChangeHistoryDialog.tsx`, `CompareDialog.tsx`, share links |
| **Cities, Stations & Ships** | [`src/render/cityPlan.ts`](src/render/cityPlan.ts), [`src/render/stationPlan.ts`](src/render/stationPlan.ts), [`src/render/shipDesign.ts`](src/render/shipDesign.ts) | Planet surface, species, government, faith, local powers, technologies, fleets | Numbered plans and ship classes → `PlanDialog.tsx`, `ShipsPanel.tsx`, `encounters.ts` |
| **Game Master Tools** | [`src/gm/hooks.ts`](src/gm/hooks.ts), [`src/gm/encounters.ts`](src/gm/encounters.ts), [`src/gm/cast.ts`](src/gm/cast.ts), [`src/gm/party.ts`](src/gm/party.ts) | Wars, officials, factions, local powers, mysteries, wild regions, trade, `routing.ts` | Adventures, d20 tables, characters, the party → `GameMasterDialog.tsx`, the trail in `GalaxyCanvas.tsx`, fog in `playerView.ts` |
| **Planet Surfaces** | [`src/sim/surface.ts`](src/sim/surface.ts), [`src/render/settlements.ts`](src/render/settlements.ts), [`src/render/surfacePaint.ts`](src/render/surfacePaint.ts) | Biome, water, temperature, deposits, people, prosperity, jobs, `placeNames` | Terrain, rivers, climate, cities, sites, and their pictures → `SurfaceView.tsx`, `planetLook.ts` |
| **Planets from Orbit** | [`src/render/planetLook.ts`](src/render/planetLook.ts), [`src/state/planetLooks.ts`](src/state/planetLooks.ts) | Planet surfaces, atmosphere, rings, moons, star position | Lit, turning globes, worked out in `planet.worker.ts` → `SystemCanvas3D.tsx` |
| **Borders, Emblems & 3D Rendering** | [`src/render/empireBorders.ts`](src/render/empireBorders.ts), [`src/render/emblem.ts`](src/render/emblem.ts), [`src/render/GalaxyCanvas.tsx`](src/render/GalaxyCanvas.tsx), [`src/render/SystemCanvas3D.tsx`](src/render/SystemCanvas3D.tsx) | `GalaxyData`, `displayYear`, `mapMode`, `layers`, `selection` | Marching-squares organic borders, cross-hatched contested zones, unified `Unions` bloc borders, auto-fitted procedural emblems/names, mode-aware space clicking, animated 3D warships & convoys, 3D orbital system view |
| **Inspectors, Dossiers & Exporters** | [`src/components/RightInspector.tsx`](src/components/RightInspector.tsx), [`src/components/NationsDrawer.tsx`](src/components/NationsDrawer.tsx), [`src/components/LeftSidebar.tsx`](src/components/LeftSidebar.tsx), [`src/export/exporters.ts`](src/export/exporters.ts) | `GalaxyData`, `selection`, user controls | `(i)` control explanations, Empire/Federation/Fleet/Convoy/System/Region inspectors, itemized budget tables, Nations dossier, JSON save/load, PNG & layered SVG export |
| **Background Work** | [`src/state/sim.worker.ts`](src/state/sim.worker.ts), [`simClient.ts`](src/state/simClient.ts), [`simJobs.ts`](src/state/simJobs.ts) | Generate, regenerate, and advance jobs | Progress and the changed parts of the galaxy, or a cancelled job → `App.tsx`, `BusyVeil.tsx` |
| **Editor & State** | [`src/edit/`](src/edit), [`src/state/`](src/state) | `GalaxyData`, user edits, locks | New immutable `GalaxyData` per edit (one undo step each), autosave, saved maps, player copies → `App.tsx`, `Root.tsx` |
| **Lane Classes & Trade Routes** | [`src/sim/roads.ts`](src/sim/roads.ts) | Freight, populous worlds, fleets, battles, technology, national budgets | Lane class, traffic and history, named routes → trade reach and industry in `economy.ts`, settlement and war targets in `history.ts`, war goals in `warfare.ts`, `crises.ts`, `culture.ts`, `population.ts`, `routing.ts`, `regions.ts` |
| **Data Views & Styles** | [`lenses.ts`](src/render/lenses.ts), [`mapStyle.ts`](src/render/mapStyle.ts) | `GalaxyData`, chosen view, `galaxy.style` | Region colors, legend, fonts, backgrounds → `GalaxyCanvas.tsx`, `exporters.ts` |
| **Travel, Tables & Sharing** | [`routing.ts`](src/sim/routing.ts), [`tables.ts`](src/components/tables.ts), [`share.ts`](src/export/share.ts) | Hyperlanes, `galaxy.travel`, `GalaxyConfig` | Routes and travel days, CSV, share links → `RoutePanel.tsx`, `TablesDialog.tsx`, `SystemSheet.tsx`, `MapsDialog.tsx` |

---

## 4. Map Modes & Click Behavior Summary

| Map Mode | Visible Territory Layer | Clicking Open Space Selects |
| --- | --- | --- |
| **Political** | Organic empire borders + cross-hatched shared multi-nation zones + auto-fitted emblems/names + live fleets & convoys | Owning Empire (or cycles co-owners on cross-hatched shared zones) |
| **Unions** | Merged Federation & Overlord-Vassal bloc borders, dashed internal member borders, subdued unaligned states + live fleets & convoys | Federation (for federation blocs) or Overlord/Independent Empire |
| **Hierarchy** | Zoom-LOD 5-tier Voronoi regions (`Quadrants → Super Sectors → Sectors → Sub-Sectors`) | Active hierarchy region at current zoom tier |
| **Regions** | Nested regions of settled space, lanes by class, numbered trade routes, outlying powers, grid | Owning Empire |
| **Color by…** | One of ten data views: divisions, species, faith, factions, specialties, population, wealth, technology, resources, or danger | Owning Empire |
| **Space** | Nebulae, gravity vector field, stars, and hyperlanes (no political overlays) | Galactic Overview |

Wild regions are drawn as dotted outlines with their names wherever the **Wild space** layer is on. Double-click a star for its orbital view, and zoom in on a planet there to reach its surface map.
