# Aether — Features & Systems Feedback Map

This document maps every simulation, rendering, and editing subsystem in **Aether** and shows **how each system feeds into and constrains the others**.

---

## 1. Master Systems Architecture & Feedback Loop

```mermaid
flowchart TD
    subgraph GEN["1. Galaxy Generation & Astrophysics"]
        GRAV["Gravity Vector N-Body Sim — (src/sim/gravity.ts)"]
        HIER["5-Tier Spatial Hierarchy — (src/sim/hierarchy.ts)"]
        SYS["Stars, Stellaris Planets & Moons — (src/sim/systems.ts)"]
        LANES["Hyperlane Network & Density — (src/sim/systems.ts)"]
    end

    subgraph CIV["2. Civilizations, Governments & Politics"]
        LIFE["Deep Time: Life, Sapience & Precursors — (src/sim/deepTime.ts)"]
        RULERS["Rulers & Successions — (src/sim/leaders.ts)"]
        CULTURE["Migration, New Species & Faiths — (src/sim/culture.ts)"]
        POP["Population: Ages, Work, Migration & Manpower — (src/sim/population.ts)"]
        TECH["Technologies — (src/sim/technology.ts)"]
        GOV["6x3 Ethics-Aligned Governments — (src/sim/politics.ts)"]
        DIPLO["Bilateral Relations (-100..+100) — (src/sim/politics.ts)"]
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
    end

    subgraph UI["5. 3D Map, Modes, Inspectors & Live Editor"]
        BORDERS["Organic & Cross-Hatched Borders — (src/render/empireBorders.ts)"]
        CANVAS["3D Galaxy & Orbital Viewers — (src/render/GalaxyCanvas.tsx)"]
        EDITOR["Live Map Editor & Timeline — (src/App.tsx)"]
    end

    %% Generation feeds
    GRAV -->|"3D star positions & core clearance"| HIER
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
    TECH -->|"Output, stability & combat bonuses"| PROD
    TECH -->|"Synthetic minds can revolt"| CRISES
    CRISES -->|"Coalitions & armistices"| WARS
    CRISES -->|"Plagues follow migration & trade"| CULTURE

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

### D. Live Editor & Timeline Reactivity Loop

Every manual edit propagates immediately through the real simulation pipelines without regenerating the galaxy.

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
| **5-Tier Spatial Hierarchy** | [`src/sim/hierarchy.ts`](src/sim/hierarchy.ts) | Gravity-simulated star positions, subdivision counts | Watertight `Quadrant → SuperSector → Sector → SubSector` Voronoi polygons & centroids → `systems.ts`, `GalaxyCanvas.tsx`, `LeftSidebar.tsx` |
| **Stars, Planets & Hyperlanes** | [`src/sim/systems.ts`](src/sim/systems.ts) | Hierarchy regions, `seed`, `hyperlaneDensity` | Spectral classes, Stellaris-classified planets, moons, deposit capacities, 100%-connected hyperlane graph → `economy.ts`, `history.ts`, `fleets.ts`, `politics.ts` |
| **Shared Multi-Nation Ownership** | [`src/sim/ownership.ts`](src/sim/ownership.ts) | Per-planet colonies & per-station owners inside each system | Primary controller, co-owner lists, proportional border shares → `empireBorders.ts`, `history.ts`, `RightInspector.tsx`, `SystemModal.tsx` |
| **6×3 Governments & Diplomacy** | [`src/sim/politics.ts`](src/sim/politics.ts) | Species ethics/archetype/traits, hyperlane borders, trade volume, conquests, war grievances, unions | 18 government sub-types, `internalDivisionStyle`, `-100..+100` opinions, 10 stances, vassal loyalty → `history.ts`, `economy.ts`, `emblem.ts`, `RightInspector.tsx`, `NationsDrawer.tsx` |
| **6-Resource Economy & Upkeep** | [`src/sim/economy.ts`](src/sim/economy.ts) | Planet/moon capacities, orbital harvesters, hyperlanes, rivalries, physical fleets, stations, vassal treaties, government sprawl | Capacity-bounded extraction/manufacturing, blockade-respecting `TradeRoute`s, hard food pop caps/famines, itemized `EmpireUpkeepBreakdown`, `fiscalHealth`, `stability`, `munitionsRatio` → `fleets.ts`, `history.ts`, UI |
| **Physical Military & Trade Fleets** | [`src/sim/fleets.ts`](src/sim/fleets.ts) | Hyperlane adjacency, trade routes, national Alloy/Energy/Munitions output, naval capacity, combat casualties, battlefronts | Named `MilitaryFleet` task forces (4 hull classes, patrol/strike routes, upkeep) & `TradeFleet` convoys (freighters, cargo, fuel/hull upkeep) → `economy.ts`, `history.ts`, `GalaxyCanvas.tsx`, `RightInspector.tsx` |
| **History & Era Simulation** | [`src/sim/history.ts`](src/sim/history.ts) | `historyYears`, `lifeProbability`, `aggressionFactor`, `consolidationFactor`, `powerImbalance`, all sim engines | Colonization from Year 0 (first starflight), orbital rigs, Ecumenopoleis, wars, shared-system sieges, subjugation, federations, schisms, fallen empires, epoch snapshots & chronicle → `generator.ts`, `App.tsx`, `ChronicleDrawer.tsx` |
| **Deep Time** | [`src/sim/deepTime.ts`](src/sim/deepTime.ts) | Star ages, biomes, `lifeProbability` | Dated origins of life and sapience, precursors, first-flight dates → `history.ts`, `ChronicleDrawer.tsx` |
| **Population** | [`src/sim/population.ts`](src/sim/population.ts) | Food, consumer goods, habitability, technology, wars | Age groups, jobs, unemployment, education, prosperity, migration, manpower → `economy.ts`, `fleets.ts`, `history.ts`, `PopulationPanel.tsx` |
| **Rulers, Culture, Technology & Crises** | [`leaders.ts`](src/sim/leaders.ts), [`warfare.ts`](src/sim/warfare.ts), [`culture.ts`](src/sim/culture.ts), [`technology.ts`](src/sim/technology.ts), [`crises.ts`](src/sim/crises.ts) | History state for the current step, `crisisFactor` | Rulers, wars and treaties, population mixes, faiths, technologies, galaxy-wide threats → `chronicle.ts`, `NationLife.tsx` |
| **Chronicle & Wording** | [`src/sim/chronicle.ts`](src/sim/chronicle.ts), [`src/sim/narrative.ts`](src/sim/narrative.ts) | Event log, timeline snapshots | Named wars, major eras, fallen-empire epitaphs, event descriptions → `ChronicleDrawer.tsx`, `NationsDrawer.tsx`, `RightInspector.tsx` |
| **Borders, Emblems & 3D Rendering** | [`src/render/empireBorders.ts`](src/render/empireBorders.ts), [`src/render/emblem.ts`](src/render/emblem.ts), [`src/render/GalaxyCanvas.tsx`](src/render/GalaxyCanvas.tsx), [`src/render/SystemCanvas3D.tsx`](src/render/SystemCanvas3D.tsx) | `GalaxyData`, `displayYear`, `mapMode`, `layers`, `selection` | Marching-squares organic borders, cross-hatched contested zones, unified `Unions` bloc borders, auto-fitted procedural emblems/names, mode-aware space clicking, animated 3D warships & convoys, 3D orbital system view |
| **Inspectors, Dossiers & Exporters** | [`src/components/RightInspector.tsx`](src/components/RightInspector.tsx), [`src/components/NationsDrawer.tsx`](src/components/NationsDrawer.tsx), [`src/components/LeftSidebar.tsx`](src/components/LeftSidebar.tsx), [`src/export/exporters.ts`](src/export/exporters.ts) | `GalaxyData`, `selection`, user controls | `(i)` control explanations, Empire/Federation/Fleet/Convoy/System/Region inspectors, itemized budget tables, Nations dossier, JSON save/load, PNG & layered SVG export |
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
| **Space** | Nebulae, gravity vector field, stars, and hyperlanes (no political overlays) | Galactic Overview |
