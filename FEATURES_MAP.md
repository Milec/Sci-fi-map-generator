# Aether — Features & Systems Feedback Map

This document maps every simulation, rendering, and editing subsystem in **Aether** and details how each module feeds into and constrains the others.

---

## 1. Master Systems Architecture & Feedback Loop

```mermaid
flowchart TD
    subgraph GEN["1. Galaxy Generation & Astrophysics"]
        GRAV["Gravity Vector N-Body Sim — (src/sim/gravity.ts)"]
        SHAPE["Shapes, Drawings & Scope — (src/sim/reshape.ts)"]
        HIER["5-Tier Spatial Hierarchy — (src/sim/hierarchy.ts)"]
        SYS["Stars, Planets & Moons — (src/sim/systems.ts)"]
        LANES["Hyperlane Network & Density — (src/sim/systems.ts)"]
    end

    subgraph CIV["2. Civilizations, Governments & Politics"]
        LIFE["Prehistory: Life, Sapience & Precursors — (src/sim/deepTime.ts)"]
        RULERS["Rulers & Successions — (src/sim/leaders.ts)"]
        DYN["Ruling Families — (src/sim/dynasties.ts)"]
        TONGUE["Species Origins & Languages — (src/sim/species.ts, src/sim/tongue.ts)"]
        CULTURE["Migration, Speciation & Faiths — (src/sim/culture.ts)"]
        SPEECH["Language Families & Customs — (src/sim/language.ts)"]
        FAITH["Religion: Doctrines, Sects & Holy Sites — (src/sim/religion.ts)"]
        FIGURES["Notable People — (src/sim/figures.ts)"]
        LAW["Law, Classes & Reform — (src/sim/law.ts)"]
        CITIES["Cities & Daily Life — (src/sim/cities.ts, daily.ts)"]
        NATURE["Skies, Climate & Ecology — (src/sim/astronomy.ts, climate.ts, ecology.ts)"]
        POP["Population: Demographics, Jobs, Migration & Manpower — (src/sim/population.ts)"]
        TECH["70 Technologies in 7 Fields — (src/sim/technology.ts, breakthroughs.ts)"]
        GOV["6x3 Ethics-Aligned Governments — (src/sim/politics.ts)"]
        DIPLO["Bilateral Relations (-100..+100) — (src/sim/politics.ts)"]
        ADMIN["Territorial Divisions & Offices — (src/sim/administration.ts)"]
        FACTIONS["Factions: Support, Approval & Power — (src/sim/factions.ts)"]
        SPECIAL["Specialized Worlds — (src/sim/specialize.ts, src/sim/specialties.ts)"]
        WORLDS["World Details: Features, Phenomena & Local Powers — (src/sim/worlds.ts, src/sim/features.ts)"]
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
        ARMIES["Armies, Garrisons & Landings — (src/sim/armies.ts, landings.ts)"]
        CAMPAIGNS["Sieges, Occupations & Treaties — (src/sim/campaigns.ts)"]
        CRISES["Plagues, Machine Revolts & Swarms — (src/sim/crises.ts)"]
        WILDS["Wild Space: Nebulae, Dead Zones, Nests, Guardians & Pirates — (src/sim/wilds.ts)"]
    end

    subgraph UI["5. 3D Map, Modes, Inspectors & Live Editor"]
        BORDERS["Organic & Cross-Hatched Borders — (src/render/empireBorders.ts)"]
        CANVAS["3D Galaxy & Orbital Viewers — (src/render/GalaxyCanvas.tsx)"]
        EDITOR["Live Map Editor & Timeline — (src/App.tsx)"]
    end

    subgraph READ["6. Derived Views & Reference (computed on demand, never stored)"]
        CHRON["History: Major Eras & Named Wars — (src/sim/chronicle.ts)"]
        STORY["Story Mode — (src/sim/story.ts)"]
        CODEX["Codex — (src/sim/codex.ts)"]
        FACES["Portraits & Family Trees — (src/render/portrait/, src/components/FamilyTree.tsx)"]
        BOOK["Book Export — (src/export/book.ts)"]
        SURFACE["Planet Surfaces & Cities — (src/sim/surface.ts, src/render/settlements.ts)"]
        ORBIT["Orbital Planet Globes — (src/render/planetLook.ts)"]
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
    LANES -->|"Unblockaded BFS paths"| TRADE
    LANES -->|"Patrol & strike corridors"| FLEETS

    %% Civilizations & politics feeds
    LIFE -->|"Species traits, ethics & homeworlds"| GOV
    GOV -->|"Border tension mult & sprawl factor"| DIPLO
    GOV -->|"Sprawl overhead & Gestalt rules"| UPKEEP
    GOV -->|"Emblem styling"| CANVAS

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
    POP -->|"Workforce staffs farms, mines & factories"| PROD
    POP -->|"Manpower & reserves set naval capacity"| FLEETS
    POP -->|"Education & researchers speed tech"| TECH
    POP -->|"Migration shifts demographics"| CULTURE
    PROD -->|"Food & goods drive growth & prosperity"| POP
    WARS -->|"Casualties & refugees"| POP
    CRISES -->|"Plague mortality"| POP

    %% Rulers, culture, technology & crises
    LIFE -->|"Species & first FTL dates"| CULTURE
    RULERS -->|"Traits modify war, unrest & research"| WARS
    LIFE -->|"Body type & home climate"| TONGUE
    TONGUE -->|"Names, climate preference"| CULTURE
    EARTH["Earth-Inspired Cultures — (src/sim/cultures.ts)"] -->|"Words, names, titles, customs"| TONGUE
    TONGUE --> SPEECH
    SPEECH -->|"Shared speech, bans"| DIPLO
    CULTURE --> FAITH
    FAITH -->|"Holy worlds & militant or pacifist faiths"| WARS
    FAITH -->|"Founders & martyrs"| FIGURES
    FAITH -->|"Doctrines"| LAW
    FIGURES -->|"Commanders"| CAMPAIGNS
    FIGURES -->|"Discoveries"| TECH
    FIGURES -->|"Leaders of reform"| LAW
    LAW -->|"Labor, schooling, crime"| PROD
    LAW -->|"Unrest"| FACTIONS
    WARS --> CAMPAIGNS
    POP -->|"Soldiers"| ARMIES
    FLEETS -->|"Troop capacity"| ARMIES
    ARMIES -->|"Worlds taken or held"| CAMPAIGNS
    ARMIES -->|"The dead"| POP
    ARMIES -->|"Odds of a landing"| WARPLANS["War Planning & Secession — (src/sim/warfare.ts, officials.ts)"]
    ARMIES -->|"Language, faith & fevers"| GARRISONED["Garrisoned Peoples — (src/sim/language.ts, culture.ts, crises.ts)"]
    ARMIES -->|"Veterans & war dead"| VETERANS["Reform Movements — (src/sim/law.ts)"]
    ARMIES -->|"Munitions, food & alloys"| UPKEEP
    FLEETS --> NAVY["Named Warships — (src/sim/navy.ts)"]
    NAVY -->|"Crew quality & flagships"| WARS
    WARS -->|"Prizes, honors & wrecks"| NAVY
    DIPLO --> DEALS["Embassies, Pacts, Disputes & Plots — (src/sim/diplomacy.ts)"]
    DEALS -->|"Grounds for war"| WARS
    DEALS -->|"Trust & exposed plots"| DIPLO
    PROD --> FIRMS["Companies — (src/sim/companies.ts)"]
    FIRMS -->|"Commerce & loans"| UPKEEP
    FIRMS -->|"Shared trade"| DEALS
    NAVY -->|"Mutinied ships"| BANDS["Pirate Crews — (src/sim/pirates.ts)"]
    BANDS -->|"Raid strength"| WILDS
    BANDS -->|"Risk to cargo"| PROD
    FIRMS -->|"Pay for expeditions"| WILDS
    EXILES -->|"Legions of exiles"| WARS
    EXILES -->|"Crews from the camps"| BANDS
    DEALS -->|"Hired raids"| BANDS
    WARS -->|"Refugees"| EXILES["Migrant Communities — (src/sim/migrants.ts)"]
    EXILES -->|"Kinship"| DIPLO
    EXILES -->|"Money sent home"| UPKEEP
    CAMPAIGNS -->|"Sacked cities"| CITIES
    CAMPAIGNS -->|"Occupied worlds produce less"| PROD
    CITIES -->|"Old quarters & ruins"| SURFACE
    CODEX --> BOOK
    NATURE -->|"Harvests, disease"| POP
    PROD -->|"Industry warms worlds"| NATURE
    TONGUE -->|"Names & lifespans"| DYN
    DYN -->|"Heirs, regents & claimants"| RULERS
    DYN -->|"Marriage claims & succession wars"| WARS
    DYN -->|"Kinship, age & office"| FACES
    FACES -->|"Portraits & trees"| CODEX
    RULERS -->|"Disputed successions split nations"| WARS
    CULTURE -->|"Shared faith & kinship (+/- opinion)"| DIPLO
    CULTURE -->|"Foreign rule & dissent raise unrest"| UPKEEP
    TECH -->|"Output, upkeep & admin modifiers"| PROD
    TECH -->|"Combat stats, naval cap & crew survival"| FLEETS
    TECH -->|"Births, education, capacity & lifespan"| POP
    TECH -->|"Species & faith tolerance"| CULTURE
    TECH -->|"Official loyalty"| OFFICIALS
    TECH -->|"Diplomatic opinion"| DIPLO
    TECH -->|"Expedition success rate"| WILDS
    TECH -->|"Terraformed & shattered worlds"| SYS
    WARS -->|"Stolen & captured technologies"| TECH
    TECH -->|"Synthetic minds risk revolt"| CRISES
    CRISES -->|"Coalitions & armistices"| WARS
    CRISES -->|"Plagues spread via migration & trade"| CULTURE

    %% Territory, officials & wild space
    FACTIONS -->|"Member loyalty"| OFFICIALS
    WORLDS -->|"Local powers & unrest"| FACTIONS
    WORLDS -->|"Planetary output modifiers"| PROD
    PROD -->|"Resource deficits"| SPECIAL
    SPECIAL -->|"Specialized production"| PROD
    SPECIAL -->|"Faction support & strikes"| FACTIONS
    SPECIAL -->|"Fields, foundries & docks"| SURFACE
    WORLDS -->|"Terrain overrides & landmarks"| SURFACE
    GOV -->|"Division rule & succession laws"| ADMIN
    LANES -->|"Junctions & branches shape divisions"| ADMIN
    ADMIN -->|"Top division officeholders"| OFFICIALS
    RULERS -->|"Kinship, dismissals & appointments"| OFFICIALS
    OFFICIALS -->|"Usurpers & elected successors"| RULERS
    OFFICIALS -->|"Rebellions & defections"| WARS
    OFFICIALS -->|"Governance efficiency"| PROD
    SYS -->|"Star positions, nebulae & hazards"| WILDS
    WILDS -->|"Colonization barriers, lost expeditions & raids"| WARS
    WILDS -->|"Rewards from cleared regions"| PROD
    WARS -->|"Abandoned frontiers revert to wild"| WILDS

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
    EDITOR -->|"Advance history (+100y / +500y / Run)"| WARS
    ADMIN -->|"Divisions map view"| CANVAS
    WILDS -->|"Dotted outlines & labels"| CANVAS

    %% Reading & exploring
    WARS -->|"Event log & snapshots"| CHRON
    CHRON -->|"Key turning points"| STORY
    CHRON -->|"Wars, eras & fallen summaries"| CODEX
    STORY -->|"Camera flights & timeline jumps"| CANVAS
    SYS -->|"Biome, water, temperature & deposits"| SURFACE
    POP -->|"City scale, prosperity & jobs"| SURFACE
    SURFACE -->|"Terrain, clouds & night lights"| ORBIT
```

---

## 2. Core Simulation Feedback Loops

### Ecology & Language

```mermaid
graph TD
    STAR["Star, orbit, moons"] --> SKY["Days, seasons, tides (astronomy.ts)"]
    SKY -->|"Farming, energy"| ECO["Economy & population"]
    ECO -->|"Industry"| WARM["Warming (climate.ts)"]
    ECO -->|"Crowding, mining"| LIFE["Native life (ecology.ts)"]
    WARM -->|"Floods, droughts, new climates"| ECO
    WARM --> LIFE
    LIFE -->|"Crops, blights, native disease"| ECO
    SHIPS["Trade routes"] -->|"Seeds and pests"| LIFE
    SHIPS --> TRADE["Trade languages & loanwords"]
    BORDER["Borders & distance"] --> SPLIT["Languages diverge (language.ts)"]
    SPLIT --> MEAN["Etymology & glosses (etymology.ts)"]
    SPLIT --> SPOKEN["Languages & customs per world"]
    TRADE --> SPOKEN
    SPOKEN -->|"Shared language, bans"| POL["Diplomacy & unrest"]
    POL -->|"Conquest"| NAMES["Renamed stars, extinct languages"]
    NAMES --> SPOKEN
```

### Distance, Finance & Causes

```mermaid
graph TD
    RULES["Ship Speed & Message Rules"] --> DELAY["Communication delay (distance.ts)"]
    LANES["Hyperlanes, Nebulae, Signal Technologies"] --> DELAY
    DELAY --> SELF["Local autonomy"]
    DELAY --> SUPPLY["Fleet supply"]
    DELAY --> PRICE["Prices & regional goods"]
    SELF -->|"Lower tax collection"| FIN["Public finance (finance.ts)"]
    SELF --> LOYAL["Officials' loyalty, autonomists, cultural drift"]
    PRICE --> FIN
    WAR["Wars"] --> FIN
    SUPPLY --> WAR
    PRICE -->|"Scarce goods"| WAR
    FIN -->|"Crashes, defaults, inflation, inequality"| UNREST["Unrest & grievances (causes.ts)"]
    LOYAL --> UNREST
    UNREST --> SPLIT["Secessions, coups, revolts"]
    SPLIT --> WHY["Causal links recorded on events"]
    WHY --> READ["Causes in Event Log, collapse analysis in Codex"]
```

### Faith, People & Society

```mermaid
flowchart LR
    G["Grievances: poverty, bonded labor, inequality"] --> M["Reform movement"]
    P["Notable person"] -->|"leads"| M
    M -->|"wins"| L["New law"]
    M -->|"suppressed"| U["Unrest & exile"]
    L --> C["Social classes, schooling & crime"]
    C --> G
    F["Faith"] -->|"doctrines"| L
    F -->|"schism"| S["Sect with its own founder"]
    S --> F
    W["War"] -->|"siege & sack"| T["City in ruins"]
    T -->|"rebuilt over years"| T2["City with historic quarters"]
    W -->|"occupation"| R["Uprising or treaty"]
    U --> W
```

- Daily life (`daily.ts`) and book exports (`book.ts`) are derived on demand without mutating saved data.
- Legacy saves progressively gain laws, doctrines, notable people, and city histories as simulation advances.

### System Dependencies

Cross-system data dependencies verified by `src/sim/links.test.ts`.

```mermaid
flowchart LR
    FAC["Factions"] <-->|"back or oppose reform; react to laws, crime & bans"| LAW["Law & Crime"]
    FAC -->|"hawks in power"| WAR["War"]
    LAW -->|"escaped laborers"| WAR
    LAW -->|"lawless ports"| PIR["Pirate havens"]
    LAW -->|"contract enforcement"| MON["Finance & Credit"]
    CUS["Customs"] -->|"inheritance rules"| HOU["Ruling Houses"]
    CUS -->|"shared customs"| DIP["Diplomacy"]
    CUS -->|"attitude toward outsiders"| LAW
    HOU -->|"relatives command fleets"| PEO["Notable People"]
    HOU -->|"deposed houses keep strongholds"| LOC["Local Powers"]
    HOU -->|"marriages & succession claimants"| DIP
    PEO -->|"major works"| DIP
    PEO -->|"bankers bail out or refuse credit"| MON
    FAITH["Faith"] -->|"pilgrimage revenue"| MON
    FAITH -->|"pilgrim transmission"| PLA["Plague"]
    PLA -->|"conversions"| FAITH
    FAITH -->|"obedience"| OFF["Officials"]
    LAW -->|"courts"| OFF
    CLI["Climate"] -->|"harvest losses"| WAR
    CLI --> FAC
    WAR -->|"ruined cities"| CIT["Cities"]
    CIT -->|"lost industry & memorials"| MON
    MON -->|"reconstruction funding"| CIT
    FED["Federations"] -->|"shared research, medicine & bailouts"| MON
```

- Game Master tools, Story Mode, and System Sheets read the same state: escaped laborers, defaults, banned languages, occupied worlds, holy sites, ruined cities, and living notable people surface directly as adventure hooks, encounters, and NPCs.

### A. Economic, Trade Convoy & State Upkeep Loop

Empires operate under binding resource constraints because every system, colony, orbital station, trade convoy, and military fleet draws continuous upkeep per epoch.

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

`empire.fleetPower` is computed directly from physical warships commissioned and maintained by national industry rather than an abstract scalar.

```mermaid
flowchart LR
    IND["Alloy, Energy & Munitions Output"] --> BUILD["Shipyard Commissioning — (Corvettes -> Battleships by Tech)"]
    INFRA["Starports, Citadels, Systems & Pop"] --> CAP["Naval Capacity"]
    BUILD --> FLEETS["Physical Military Fleets — (CapitalGuard, StrikeForce, Patrol, Escort)"]
    CAP -->|"Exceeding Cap multiplies upkeep"| COST["Fleet Upkeep Drain"]
    FLEETS --> COST
    FLEETS --> SHIPS["Named Warships & Battle Honors"]
    SHIPS -->|"Crew quality"| COMBAT
    COST -->|"Unpaid crews"| MUT["Mutinies, Defections & Pirates"]
    MUT --> SHIPS
    COST -->|"Maint Ratio & Munitions Supply"| COMBAT["Effective Combat Power"]
    BLOC["Federation & Overlord Deterrence"] --> COMBAT
    COMBAT --> BATTLE["Frontier Battles & Sieges"]
    BATTLE -->|"Ship Casualties"| FLEETS
    BATTLE -->|"Annexation / Contested Shared System"| TERR["Territory & Cross-Hatched Borders"]
    BATTLE -->|"Decisive Victory on Smaller State"| SUBJ["Vassal Subjugation"]
    TERR -->|"Expansion Threat & War Grievances"| DIPLO["Bilateral Relations"]
```

### C. Diplomacy (`-100..+100`), Border Tension & Unions Loop

Diplomatic stances and alliances emerge from border geometry, ideology, trade volume, military disparity, and war memory.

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

    ENV["Embassies, Pacts & Trade Agreements"] -->|"Good standing"| OP
    DISP["Border Disputes & Exposed Plots"] -->|"Grudges"| OP
    KIN["Migrant Communities"] -->|"Kinship"| OP
    DISP -->|"Grounds for war"| RIV
    ENV -->|"Shared trade restrains war"| RIV

    OP -->|"Opinion <= -35"| RIV["Rivalry -> Trade Blockade & War"]
    OP -->|"High Threat + Power Gap"| VASS["Diplomatic Vassalization"]
    OP -->|"Warm Opinion or Shared Feared Rival"| FED["Federation Founding & Accession"]
    OP -->|"Low Subject Loyalty"| REB["Vassal Independence War"]
    FED --> UMAP["Unions Map Mode (Merged Bloc Borders & Cohesion)"]
    VASS --> UMAP
```

### D. Administration, Officials & Rebellion Loop

Top-tier division officeholders act as autonomous political actors with traits, loyalty scores, and personal networks; lower tiers carry generated titles and succession laws. Gestalt states omit scheming officials, though peripheral divisions can still fracture.

```mermaid
flowchart LR
    GOV["Government Sub-Type (18)"] --> DIV["Divisions — (Sectors, Fleet Bases, Holy Sites, Trade Zones, ...)"]
    DIV --> LAW["Succession Law (11 types) — (Inheritance, Election, Seniority, Purchase, ...)"]
    LAW --> OFF["Top Officials — (Trait, Loyalty, Kin, Friends, Rivals)"]
    OFF -->|"Competent or corrupt"| OUT["Output & Unrest"]
    OFF -->|"Disloyal, with allies"| REB["Rebellion: Breakaway State"]
    OFF -->|"Ambitious"| USURP["Coup or Election to Power"]
    OFF -->|"Losing a war"| DEFECT["Wartime Defection"]
    USURP --> RULER["New Ruler"]
    RULER -->|"Dismissals & appointments"| OFF
    REB --> BORD["Border Changes"]
    DEFECT --> BORD
    BORD --> DIV
```

### E. Technology Loop

Research selection responds to national ethics, resource deficits, stability, and allies. Four mutually exclusive technology pairs permanently lock out their counterparts once chosen.

```mermaid
flowchart LR
    LVL["Tech Level — (Education, Researchers, Stability)"] --> PICK["Next Technology"]
    ETH["Ethics: Favored & Restricted"] --> PICK
    NEED["Deficits, Debt, Unrest, War, Plague"] --> PICK
    ALLY["Allied Tech Sharing"] --> PICK
    PICK --> KNOW["Known Technologies"]
    SPY["Espionage"] -->|"Stolen"| KNOW
    CAP["Captured Capitals"] -->|"Captured"| KNOW
    KNOW --> FX["Economy, Fleets, Population, Loyalty, Diplomacy"]
    FX --> NEED
    KNOW --> MAPS["Terraformed & Shattered Worlds"]
    KNOW --> RISK["Machine Revolts"]
    LVL -->|"Higher tech increases risk"| DARK["Dark Ages — (src/sim/ages.ts)"]
    DARK -->|"Tech regression"| KNOW
    DARK -->|"Unrest & secessions"| NEED
    GOLD["Golden Ages"] -->|"Faster research"| LVL
    SPY -->|"Detected"| GRUDGE["Diplomatic Grievances"]
```

### F. Wild Space Loop

Wild regions keep a configurable share of the galaxy unclaimed (**Wild Space** slider; `0%` disables them entirely).

```mermaid
flowchart LR
    LAY["Pre-FTL Regions — (Nebulae, Dead Zones, Nests, Guardians)"] --> BAR["Colonization Barrier"]
    BAR --> EXP["Clearing Expeditions"]
    EXP -->|"Failed"| BAR
    EXP -->|"Succeeded"| TAME["Region Opens + Reward"]
    TAME --> SETTLE["Empire Colonization"]
    SETTLE -->|"Frontier collapse"| BAR
    PIR["Pirate Havens"] -->|"Raids"| ECO["National Economies"]
    BAR --> PIR
    ECO --> EXP
```

### G. Derived Views & On-Demand Generation

All reference views, planetary surfaces, city layouts, and GM tables are deterministically derived from the finished `GalaxyData` on demand, preserving seed determinism and backward compatibility with older saves. Only user-authored edits (custom landmark names, saved hooks, edited NPC profiles, and party logs) are persisted.

```mermaid
flowchart LR
    LOG["Event Log & Snapshots"] --> CH["History: Eras, Named Wars, Fallen Empires"]
    CH --> ST["Story Mode: Beats, Captions & Camera Flights"]
    CH --> CX["Codex: Cross-Linked Reference"]
    ST -->|"Opens linked entry"| CX
    PL["Planet: Biome, Water, Temp, Pop & Industry"] --> SU["Surface: Terrain, Rivers, Climate, Cities & Sites"]
    SU --> MAPV["Planet Map: Globe or Flat"]
    SU -->|"Background web worker"| ORB["Rotating Globes in Orbital View"]
    ORB -->|"Zoom to surface"| MAPV
    MAPV --> CITY["City Maps"]
    PW["Local Powers, Faiths, Species & History"] --> CITY
    TEC["Species & Technologies"] --> SHIP["Ship Classes & Station Deck Plans"]
    NOW["Wars, Officials, Factions, Wild Space, Mysteries & Trade"] --> GM["Game Master: Adventures, Encounters & NPCs"]
    PW --> GM
    SHIP -->|"Supplies encounter vessels"| GM
    GM --> PAR["Party Tracker: Route, Days & Discovered Systems"]
    CITY --> BM["Battle Maps: Layout, Furniture, Terrain & Light"]
    SHIP --> BM
    SU --> BM
    WF["World Features, Phenomena, Scars & Wildlife"] -->|"Own maps, and the look of the rest"| BM
    GM -->|"Encounters & adventures"| BM
    AFF["Companies, Embassies, Disputes, Plots, Migrants & Pirates"] --> BM
    CH -->|"Battles of named wars"| BM
    BM --> VTT["Images, Print, Foundry VTT & Universal VTT"]
    PAR -->|"Applies fog of war"| PV["Player View & Player Export"]
```

### H. Specialized Worlds Loop

```mermaid
flowchart LR
    NEED["National Resource Deficits"] --> PICK["World Assigned Specialization"]
    WHO["Ethics, Government, Wars & Borders"] --> PICK
    LAND["Biome, Deposits, Ports & Faith"] --> PICK
    PICK --> YOUNG["Young Tier"] -->|"~175 years"| SET["Established Tier"] -->|"~750 years"| GREAT["Great Tier"]
    SET --> GIVES["Output, Fleets, Defense, Research & Growth"]
    GREAT --> GIVES
    GIVES --> NEED
    SET --> BAD["Strikes, Blights, Mutinies & Collapses"]
    GREAT --> BAD
    BAD -->|"Unrest & shortages"| NEED
    BAD -->|"Permanent failure"| END["Specialization Abandoned"]
    GREAT -->|"Depletion or pollution"| LAND
    WAR["Conquest"] -->|"Downgrade or shutdown"| YOUNG
```

### I. Live Editor & Timeline Reactivity Loop

Manual edits propagate immediately through the live economy and fleet pipelines without regenerating the galaxy. Generation, regeneration, and `+100y` / `+500y` jumps execute in a web worker; manual edits and continuous **Run** execute on the main thread.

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
| **Shapes & Scope** | [`src/sim/reshape.ts`](src/sim/reshape.ts) | Gravity result, `preset`, `shape`, `scope` | Star, dust, and core positions for non-gravitational presets, custom drawn outlines, and quadrant/sector maps → `hierarchy.ts` |
| **Beyond the Map** | [`src/sim/beyond.ts`](src/sim/beyond.ts) | Edge gateways on quadrant or sector maps | External trade, technology, refugees, and raids → `economy.ts`, `population.ts`, `technology.ts`, `crises.ts` |
| **5-Tier Spatial Hierarchy** | [`src/sim/hierarchy.ts`](src/sim/hierarchy.ts) | Gravity-simulated star positions, subdivision counts | Watertight `Quadrant → SuperSector → Sector → SubSector` Voronoi polygons & centroids → `systems.ts`, `GalaxyCanvas.tsx`, `LeftSidebar.tsx` |
| **Stars, Planets & Hyperlanes** | [`src/sim/systems.ts`](src/sim/systems.ts) | Hierarchy regions, `seed`, `hyperlaneDensity` | Spectral classes, planets, moons, deposit capacities, 100%-connected hyperlane graph → `economy.ts`, `history.ts`, `fleets.ts`, `politics.ts` |
| **Shared Multi-Nation Ownership** | [`src/sim/ownership.ts`](src/sim/ownership.ts) | Per-planet colonies & per-station owners inside each system | Primary controller, co-owner lists, proportional border shares → `empireBorders.ts`, `history.ts`, `RightInspector.tsx`, `SystemModal.tsx` |
| **6×3 Governments & Diplomacy** | [`src/sim/politics.ts`](src/sim/politics.ts) | Species ethics/archetype/traits, hyperlane borders, trade volume, conquests, war grievances, unions | 18 government sub-types, `internalDivisionStyle`, `-100..+100` opinions, 10 stances, vassal loyalty → `history.ts`, `economy.ts`, `emblem.ts`, `RightInspector.tsx`, `NationsDrawer.tsx` |
| **6-Resource Economy & Upkeep** | [`src/sim/economy.ts`](src/sim/economy.ts) | Planet/moon capacities, orbital harvesters, hyperlanes, rivalries, physical fleets, stations, vassal treaties, government sprawl | Capacity-bounded extraction/manufacturing, blockade-respecting `TradeRoute`s, hard food pop caps/famines, itemized `EmpireUpkeepBreakdown`, `fiscalHealth`, `stability`, `munitionsRatio` → `fleets.ts`, `history.ts`, UI |
| **Distance & Delay** | [`src/sim/distance.ts`](src/sim/distance.ts) | Hyperlane classes, nebulae, `ships`, `messages`, signal technologies | Communication delay, local autonomy, supply effectiveness → `finance.ts`, `officials.ts`, `factions.ts`, `culture.ts`, `warfare.ts`, `history.ts` |
| **Public Finance** | [`src/sim/finance.ts`](src/sim/finance.ts) | GDP, governance, communication delay, wars, trade ties | Taxes, public debt, inflation, inequality, crashes, defaults → `economy.ts`, `fleets.ts`, `factions.ts`, unrest |
| **Regional Goods** | [`src/sim/goods.ts`](src/sim/goods.ts) | Biomes, dead stars, borders, distance | Technology-like bonuses, shortages, resource wars → `technology.ts`, `warfare.ts` |
| **Skies & Climate** | [`src/sim/astronomy.ts`](src/sim/astronomy.ts), [`src/sim/climate.ts`](src/sim/climate.ts) | Stars, orbits, moons, water, industry | Days, seasons, tides, calendars, warming → `features.ts`, `worlds.ts`, `SkyPanel.tsx` |
| **Ecology** | [`src/sim/ecology.ts`](src/sim/ecology.ts) | Biomes, species, trade routes, crowding, warming | Food webs, crops, blights, pests, native diseases → `features.ts`, `crises.ts`, `surface.ts`, `EcologyPanel.tsx` |
| **Languages & Customs** | [`src/sim/language.ts`](src/sim/language.ts), [`src/sim/tongue.ts`](src/sim/tongue.ts) | Species languages, borders, distance, trade, conquest | Language families, official and trade languages, customs, renamed stars → `politics.ts`, `leaders.ts`, `dynasties.ts`, `LanguagePanel.tsx` |
| **Earth-Inspired Cultures** | [`src/sim/cultures.ts`](src/sim/cultures.ts) | `earthCultures` share, species designer | Vocabulary, personal and family names, titles, nation nouns, customs, city landmarks → `tongue.ts`, `leaders.ts`, `administration.ts`, `politics.ts`, `language.ts`, `cityPlan.ts` |
| **Etymology** | [`src/sim/etymology.ts`](src/sim/etymology.ts), [`src/sim/tongue.ts`](src/sim/tongue.ts), [`src/components/NameNote.tsx`](src/components/NameNote.tsx) | Language lexicons, official languages, name origin metadata | Source language and English glosses for people, families, stars, nations, species, and places |
| **Religion** | [`src/sim/religion.ts`](src/sim/religion.ts) | Languages, landmarks, conquest, disputes | Doctrines, sects, holy sites, pilgrimages → `law.ts`, `warfare.ts`, `language.ts`, `FaithPanel.tsx`, `codex.ts` |
| **Notable People** | [`src/sim/figures.ts`](src/sim/figures.ts) | Faiths, discoveries, battles, expeditions, unrest | Founders, inventors, commanders, rebels, artists → `leaders.ts`, `law.ts`, `campaigns.ts`, `PeoplePanel.tsx` |
| **Law & Society** | [`src/sim/law.ts`](src/sim/law.ts) | Government, ethics, faith, living conditions, reformers | Social classes, crime, schooling, output, unrest, reform movements → `economy.ts`, `population.ts`, `LawPanel.tsx` |
| **Cities & Daily Life** | [`src/sim/cities.ts`](src/sim/cities.ts), [`src/sim/daily.ts`](src/sim/daily.ts) | Population, conquest, disasters, climate, crops, languages | City histories, daily customs, cultural trends, festivals → `surface.ts`, `cityPlan.ts`, `HabitsPanel.tsx` |
| **Armies & Ground Combat** | [`src/sim/armies.ts`](src/sim/armies.ts), [`src/sim/troops.ts`](src/sim/troops.ts), [`src/sim/landings.ts`](src/sim/landings.ts) | Serving population, technology, law, fleets, biomes, fortress worlds, unrest, finance, peace terms | Worlds taken or held, garrisons, war dead, upkeep, honors, defections → `epoch/neighbors.ts`, `campaigns.ts`, `population.ts`, `economy.ts`, `factions.ts`, `crises.ts`, `officials.ts`, `language.ts`, `culture.ts`, `law.ts`, `finance.ts`, `specialize.ts`, `gm/` |
| **Named Warships** | [`src/sim/navy.ts`](src/sim/navy.ts) | Shipyards, fleets, battles, finance, secessions, expeditions | Crew quality, battle honors, mutinies, captures, wrecks → `warfare.ts`, `epoch/neighbors.ts`, `campaigns.ts`, `codex.ts`, battle maps |
| **Diplomacy & Secret Operations** | [`src/sim/diplomacy.ts`](src/sim/diplomacy.ts) | Opinions, borders, former owners, languages, wars, ruling families | Embassies, pacts, disputes, hostages, plots, causes of war → `politics.ts`, `warfare.ts`, `economy.ts`, `technology.ts`, `factions.ts` |
| **Companies** | [`src/sim/companies.ts`](src/sim/companies.ts) | Credit, law, routes, regional goods, notable people, wars, pirates | Output, bailouts, shared trade, arms sales, lobbying, shared technology, expeditions → `economy.ts`, `finance.ts`, `diplomacy.ts`, `law.ts`, `factions.ts`, `technology.ts`, `wilds.ts`, `goods.ts`, battle maps |
| **Pirate Crews** | [`src/sim/pirates.ts`](src/sim/pirates.ts) | Pirate havens, mutinied warships, hostile neighbors, refugee camps | Raid strength, prizes, hired raids, pardons, risk to cargo → `wilds.ts`, `diplomacy.ts`, `companies.ts`, `goods.ts`, battle maps |
| **Migrant Communities** | [`src/sim/migrants.ts`](src/sim/migrants.ts) | Migration, sacked worlds, unrest, ethics | Money sent home, kinship, foreign quarters, faith, loanwords, festivals, crops, plague, exile legions → `finance.ts`, `history.ts`, `culture.ts`, `language.ts`, `daily.ts`, `ecology.ts`, `crises.ts`, `armies.ts`, `cityPlan.ts`, battle maps |
| **Search** | [`src/sim/finder.ts`](src/sim/finder.ts) | Every named entity, former names, translations | Codex pages, map positions, events → `SearchDialog.tsx` |
| **Campaigns** | [`src/sim/campaigns.ts`](src/sim/campaigns.ts), [`src/render/frontMap.ts`](src/render/frontMap.ts) | Battles, commanders, supply distance, fortress worlds | Sieges, occupations, uprisings, peace terms, frontline maps → `history.ts`, `FrontMap.tsx`, `codex.ts` |
| **Book Export** | [`src/export/book.ts`](src/export/book.ts), [`src/render/bookMap.ts`](src/render/bookMap.ts), [`src/render/familyTree.ts`](src/render/familyTree.ts) | Codex pages, selected subject and chapters | Printable HTML and text-only Markdown → `BookDialog.tsx` |
| **Causes** | [`src/sim/causes.ts`](src/sim/causes.ts), [`src/sim/motives.ts`](src/sim/motives.ts) | Grievances and events from every simulation system | Causal links and event tracing → History, Codex |
| **Physical Military & Trade Fleets** | [`src/sim/fleets.ts`](src/sim/fleets.ts) | Hyperlane adjacency, trade routes, national Alloy/Energy/Munitions output, naval capacity, combat casualties, battlefronts | Named `MilitaryFleet` task forces (4 hull classes, patrol/strike routes, upkeep) & `TradeFleet` convoys (freighters, cargo, fuel/hull upkeep) → `economy.ts`, `history.ts`, `GalaxyCanvas.tsx`, `RightInspector.tsx` |
| **History & Era Simulation** | [`src/sim/history.ts`](src/sim/history.ts), [`src/sim/epoch/`](src/sim/epoch) | `historyYears`, `lifeProbability`, `aggressionFactor`, `consolidationFactor`, `powerImbalance`, all sim engines | Colonization from Year 0 (first FTL), orbital rigs, Ecumenopoleis, wars, shared-system sieges, subjugation, federations, schisms, fallen empires, epoch snapshots & event log → `generator.ts`, `App.tsx`, `ChronicleDrawer.tsx` |
| **Prehistory** | [`src/sim/deepTime.ts`](src/sim/deepTime.ts) | Star ages, biomes, `lifeProbability` | Dated origins of life and sapience, precursor empire, first-FTL dates → `history.ts`, `ChronicleDrawer.tsx` |
| **Population** | [`src/sim/population.ts`](src/sim/population.ts) | Food, consumer goods, habitability, technology, wars | Age groups, jobs, unemployment, education, prosperity, migration, manpower → `economy.ts`, `fleets.ts`, `history.ts`, `PopulationPanel.tsx` |
| **Rulers, Culture, Technology & Crises** | [`leaders.ts`](src/sim/leaders.ts), [`warfare.ts`](src/sim/warfare.ts), [`culture.ts`](src/sim/culture.ts), [`technology.ts`](src/sim/technology.ts), [`breakthroughs.ts`](src/sim/breakthroughs.ts), [`ages.ts`](src/sim/ages.ts), [`crises.ts`](src/sim/crises.ts) | Epoch simulation state, `crisisFactor` | Rulers, wars and treaties, demographic mixes, faiths, technologies, galaxy-wide crises → `chronicle.ts`, `nation/` |
| **Ruling Families** | [`src/sim/dynasties.ts`](src/sim/dynasties.ts) | Rulers, governments, species lifespans, alliances, wars | Heirs, regents, claimants, feuds, royal marriages, cadet branches, succession wars → `leaders.ts`, `warfare.ts`, `codex.ts`, `FamilyTree.tsx` |
| **Species Origins & Languages** | [`src/sim/species.ts`](src/sim/species.ts), [`src/sim/tongue.ts`](src/sim/tongue.ts), [`src/components/SpeciesDesigner.tsx`](src/components/SpeciesDesigner.tsx) | Body type (8 alien types, plus Human through the `humans` switch), home climate, custom species from the designer | Appearance, ethics, climate comfort, names of people and places → `population.ts`, `culture.ts`, `leaders.ts` |
| **Portraits** | [`src/render/portrait/`](src/render/portrait), [`src/render/likeness.ts`](src/render/likeness.ts), [`src/state/portraits.ts`](src/state/portraits.ts) | Species look, family, age, office, woman or man by name | 2D SVG portraits of species, rulers, relatives, officials (`face.ts` and `hair.ts` handle humans; `portraits.ts` converts them to images for books) → `Codex.tsx`, `nation/`, `AdministrationPanel.tsx`, `GameMasterDialog.tsx` |
| **Administration** | [`src/sim/administration.ts`](src/sim/administration.ts) | Government sub-type, borders, lanes, populations, faiths, fleet bases | Territorial divisions, officeholders at every level, succession laws → `officials.ts`, `history.ts`, `lenses.ts`, `AdministrationPanel.tsx`, `SystemModal.tsx`, `SystemSheet.tsx`, `tables.ts`, `exporters.ts` |
| **Factions** | [`src/sim/factions.ts`](src/sim/factions.ts) | Living conditions, faiths, wars, rulers, ethics, officials | Support, approval, ruling faction, stability penalty, strikes, bans, coups, civil wars → `officials.ts`, `leaders.ts`, `economy.ts`, `FactionsPanel.tsx`, `lenses.ts` |
| **Specialized Worlds** | [`src/sim/specialties.ts`](src/sim/specialties.ts), [`src/sim/specialize.ts`](src/sim/specialize.ts), [`src/render/workMarks.ts`](src/render/workMarks.ts) | Deficits, ethics, wars, borders, biome, deposits, ports, faiths | Output, jobs, naval capacity, defense, growth, admin cost, faction support, local powers, climate damage → `economy.ts`, `population.ts`, `fleets.ts`, `officials.ts`, `factions.ts`, `culture.ts`, `surface.ts`, `SpecialtiesPanel.tsx`, `lenses.ts` |
| **World Details** | [`src/sim/worlds.ts`](src/sim/worlds.ts), [`src/sim/features.ts`](src/sim/features.ts), [`src/render/worldMarks.ts`](src/render/worldMarks.ts) | Biome, population, conquest, crises, faiths, moons | Features, active phenomena, war damage, local powers, mysteries, wildlife, moon uses, reputations & timelines → `economy.ts`, `population.ts`, `factions.ts`, `history.ts`, `surface.ts` |
| **Officials** | [`src/sim/officials.ts`](src/sim/officials.ts) | Top divisions, rulers, faiths, active wars | Loyalty, ties, governance output, rebellions, usurpers, defections → `history.ts`, `leaders.ts`, `AdministrationPanel.tsx` |
| **Wild Space** | [`src/sim/wilds.ts`](src/sim/wilds.ts) | `wildSpace`, nebulae, star types, expeditions, failed frontiers | Active wild regions by year, raids, clearing rewards → `history.ts`, `routing.ts`, `lenses.ts`, `drawWilds.ts`, `story.ts`, `codex.ts`, `WildPanel.tsx`, `tables.ts` |
| **History & Formatting** | [`src/sim/chronicle.ts`](src/sim/chronicle.ts), [`src/sim/narrative.ts`](src/sim/narrative.ts) | Event log, timeline snapshots | Named wars, major eras, fallen-empire summaries, event copy → `story.ts`, `codex.ts`, `ChronicleDrawer.tsx`, `NationsDrawer.tsx`, `RightInspector.tsx` |
| **Story Mode & Codex** | [`src/sim/story.ts`](src/sim/story.ts), [`src/sim/codex.ts`](src/sim/codex.ts) | History records, rulers, species, faiths, wild regions | Guided scene beats & captions, cross-linked Codex pages → `StoryPlayer.tsx`, `Codex.tsx`, camera flights in `GalaxyCanvas.tsx` |
| **Region Focus** | [`src/sim/focus.ts`](src/sim/focus.ts) | Any region at tier 1–4 | Filtered galaxy view for map, drawers, tables, Story, and exports → `App.tsx`, `FocusBar.tsx` (edits still apply to full galaxy) |
| **Alternate History** | [`src/sim/interventions.ts`](src/sim/interventions.ts), [`src/sim/compare.ts`](src/sim/compare.ts) | Target year, nation, and intervention type | Applied at target epoch in `history.ts` and resimulated forward → `ChangeHistoryDialog.tsx`, `CompareDialog.tsx`, share links |
| **Cities, Stations & Ships** | [`src/render/cityPlan.ts`](src/render/cityPlan.ts), [`src/render/stationPlan.ts`](src/render/stationPlan.ts), [`src/render/shipDesign.ts`](src/render/shipDesign.ts), [`src/render/shipForm.ts`](src/render/shipForm.ts) | Planet surface, species, government, faith, local powers, technologies, fleets | Numbered floor/street plans and species ship schematics → `PlanDialog.tsx`, `ShipsPanel.tsx`, `encounters.ts` |
| **Battle Maps** | [`src/battle/subjects.ts`](src/battle/subjects.ts), [`src/battle/maps.ts`](src/battle/maps.ts), [`src/battle/settlement.ts`](src/battle/settlement.ts), [`src/battle/country.ts`](src/battle/country.ts), [`src/battle/affairs.ts`](src/battle/affairs.ts), [`src/battle/plans.ts`](src/battle/plans.ts), [`src/battle/decks.ts`](src/battle/decks.ts), [`src/battle/furnish.ts`](src/battle/furnish.ts), [`src/battle/fitted.ts`](src/battle/fitted.ts), [`src/battle/roads.ts`](src/battle/roads.ts), [`src/battle/world.ts`](src/battle/world.ts), [`src/battle/wonders.ts`](src/battle/wonders.ts), [`src/battle/render.ts`](src/battle/render.ts), [`src/battle/tabletop.ts`](src/battle/tabletop.ts) | Biome, atmosphere, planetary features, phenomena, scars, mysteries, wildlife, city population, native technological age, flora, prosperity, faith, local powers, building style, ship classes, stations, wild regions, encounters, adventures, battle events, companies, embassies, disputes, hostages, secret operations, migrant communities, pirate crews, named warships | Gridded maps painted by `battle.worker.ts`; PNG, JPEG, print, Foundry VTT scenes with walls, doors, and lights, Universal VTT → `BattleDialog.tsx`, `BattleButton.tsx` |
| **Party's Ship** | [`src/battle/ownPlan.ts`](src/battle/ownPlan.ts), [`src/battle/cutout.ts`](src/battle/cutout.ts), [`src/battle/ownCrash.ts`](src/battle/ownCrash.ts), [`src/state/shipPicture.ts`](src/state/shipPicture.ts), [`src/components/ShipDialog.tsx`](src/components/ShipDialog.tsx) | An uploaded picture or Universal VTT file, `Party.ship`, the party's current system | Crash sites with the party's own ship → `subjects.ts`, `BattleDialog.tsx`, Foundry and Universal VTT exports; removed by `playerView.ts` |
| **Game Master Tools** | [`src/gm/hooks.ts`](src/gm/hooks.ts), [`src/gm/encounters.ts`](src/gm/encounters.ts), [`src/gm/cast.ts`](src/gm/cast.ts), [`src/gm/party.ts`](src/gm/party.ts) | Wars, officials, factions, local powers, mysteries, wild regions, trade, `routing.ts` | Adventure hooks, d20 encounter tables, NPC profiles, party tracker → `GameMasterDialog.tsx`, route trail in `GalaxyCanvas.tsx`, fog of war in `playerView.ts` |
| **Planet Surfaces** | [`src/sim/surface.ts`](src/sim/surface.ts), [`src/render/settlements.ts`](src/render/settlements.ts), [`src/render/surfacePaint.ts`](src/render/surfacePaint.ts) | Biome, water, temperature, deposits, population, prosperity, jobs, `placeNames` | Terrain, rivers, climate, cities, sites, and PNG maps → `SurfaceView.tsx`, `planetLook.ts` |
| **Orbital Planet Globes** | [`src/render/planetLook.ts`](src/render/planetLook.ts), [`src/state/planetLooks.ts`](src/state/planetLooks.ts) | Planet surfaces, atmosphere, rings, moons, star position | Lit rotating globes rendered asynchronously in `planet.worker.ts` → `SystemCanvas3D.tsx` |
| **Borders, Emblems & 3D Rendering** | [`src/render/empireBorders.ts`](src/render/empireBorders.ts), [`src/render/emblem.ts`](src/render/emblem.ts), [`src/render/GalaxyCanvas.tsx`](src/render/GalaxyCanvas.tsx), [`src/render/SystemCanvas3D.tsx`](src/render/SystemCanvas3D.tsx) | `GalaxyData`, `displayYear`, `mapMode`, `layers`, `selection` | Marching-squares organic borders, cross-hatched contested zones, unified `Unions` bloc borders, auto-fitted procedural emblems/labels, mode-aware hit testing, animated 3D warships & convoys, 3D orbital system view |
| **Inspectors, Dossiers & Exporters** | [`src/components/RightInspector.tsx`](src/components/RightInspector.tsx), [`src/components/NationsDrawer.tsx`](src/components/NationsDrawer.tsx), [`src/components/nation/`](src/components/nation), [`src/components/LeftSidebar.tsx`](src/components/LeftSidebar.tsx), [`src/export/exporters.ts`](src/export/exporters.ts) | `GalaxyData`, `selection`, user controls | `(i)` control help, Empire/Federation/Fleet/Convoy/System/Region inspectors, itemized budget tables, Nations dossier, JSON save/load, PNG & layered SVG export |
| **Background Workers** | [`src/state/sim.worker.ts`](src/state/sim.worker.ts), [`simClient.ts`](src/state/simClient.ts), [`simJobs.ts`](src/state/simJobs.ts) | Generate, regenerate, and advance jobs | Progress updates and simulation results with cancellation support → `App.tsx`, `BusyVeil.tsx` |
| **Editor & Persistence** | [`src/edit/`](src/edit), [`src/state/`](src/state) | `GalaxyData`, user edits, locks | Immutable `GalaxyData` snapshots (undo/redo), IndexedDB autosave, saved maps library, Player View copies → `App.tsx`, `Root.tsx` |
| **Hyperlane Classes & Trade Routes** | [`src/sim/roads.ts`](src/sim/roads.ts) | Freight, populous worlds, fleets, battles, technology, national budgets | Lane tier, traffic, named trade routes → trade range & industry in `economy.ts`, expansion & war targets in `history.ts`, war goals in `warfare.ts`, `crises.ts`, `culture.ts`, `population.ts`, `routing.ts`, `regions.ts` |
| **Data Views & Styles** | [`lenses.ts`](src/render/lenses.ts), [`mapStyle.ts`](src/render/mapStyle.ts) | `GalaxyData`, active lens, `galaxy.style` | Region colors, legend, fonts, backgrounds → `GalaxyCanvas.tsx`, `exporters.ts` |
| **Travel, Tables & Sharing** | [`routing.ts`](src/sim/routing.ts), [`tables.ts`](src/components/tables.ts), [`share.ts`](src/export/share.ts) | Hyperlanes, `galaxy.travel`, `GalaxyConfig` | Routes and travel days, CSV tables, seed share links → `RoutePanel.tsx`, `TablesDialog.tsx`, `SystemSheet.tsx`, `MapsDialog.tsx` |

---

## 4. Map Modes & Click Behavior Summary

| Map Mode | Visible Territory Layer | Clicking Open Space Selects |
| --- | --- | --- |
| **Political** | Organic empire borders + cross-hatched shared multi-nation zones + auto-fitted emblems/labels + live fleets & convoys | Owning Empire (or cycles co-owners on cross-hatched shared zones) |
| **Unions** | Merged Federation & Overlord-Vassal bloc borders, dashed internal member borders, subdued unaligned states + live fleets & convoys | Federation (for federation blocs) or Overlord/Independent Empire |
| **Hierarchy** | Zoom-adaptive 5-tier Voronoi regions (`Quadrants → Super Sectors → Sectors → Sub-Sectors`) | Active hierarchy region at current zoom tier |
| **Regions** | Concentric regions of settled space, tiered hyperlanes, numbered trade routes, outlying powers, coordinate grid | Owning Empire |
| **Color by…** | Fifteen data views: divisions, species, languages, faith, factions, specialties, population, wealth, cost of living, staple crops, technology, distance, resources, ecology, or danger | Owning Empire |
| **Space** | Nebulae, gravity vector field, stars, and hyperlanes (no political overlays) | Galactic Overview |

Wild regions render as dotted outlines with labels whenever the **Wild Space** layer is enabled. Double-click any star system to open its 3D orbital view, and zoom into a planet or moon to open its surface map.
