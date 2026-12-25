import type { Empire, FactionKind, LocalPowerKind, Planet, PlanetBiome, SpecialtyKind, StarSystem, WorldSpecialty } from '../types/galaxy';
import type { RGB, WorldEffects } from './features';

/**
 * What a world is for. A nation with a few planets lets each of them do a bit of everything; a large one
 * gives whole worlds over to a single task. They do that task far better, and everything else worse.
 * Everything here is data. How worlds take up a task and lose it again is in `specialize.ts`.
 */

export type SpecialtyGroup = 'food' | 'digging' | 'industry' | 'trade' | 'learning' | 'war' | 'spirit' | 'people';
export const SPECIALTY_GROUPS: Record<SpecialtyGroup, { label: string; covers: string }> = {
  food: { label: 'Food', covers: 'Agri-worlds' },
  digging: { label: 'Mining and energy', covers: 'Mining and reactor worlds' },
  industry: { label: 'Industry', covers: 'Forge, factory, and shipyard worlds' },
  trade: { label: 'Trade and rule', covers: 'Market and chancery worlds' },
  learning: { label: 'Learning', covers: 'University, hospital, and nexus worlds' },
  war: { label: 'War', covers: 'Fortress, arsenal, and prison worlds' },
  spirit: { label: 'Faith and rest', covers: 'Shrine, pleasure, garden, and memorial worlds' },
  people: { label: 'People', covers: 'Hive and brood worlds' },
};

type Fx = Partial<WorldEffects>;
export interface Trouble {
  name: string;
  /** # is the world and @ its nation */
  begin: string[];
  fx: Fx;
  /** Share of the people it kills each generation */
  deadly?: number;
  unrest?: number;
}
export interface SpecialtyDef {
  name: string;
  /** The same work under other skies */
  localNames?: Partial<Record<PlanetBiome, string>>;
  group: SpecialtyGroup;
  what: string;
  /** What gets better, and what is given up for it, once the world is well established */
  fx: Fx;
  goods?: Partial<Record<'alloys' | 'consumerGoods' | 'munitions', number>>;
  /** Crews and hulls it adds to the navy, and how much harder its system is to take */
  crews?: number;
  guard?: number;
  /** Children and the sick across the whole nation who live because of it, and how well the nation is run */
  care?: number;
  rule?: number;
  /** How many hands each kind of work wants, next to an ordinary world */
  work: { farming: number; extraction: number; industry: number };
  /** Added to the share of people who study */
  scholars?: number;
  on: PlanetBiome[];
  /** At most this share of a nation's worlds; those marked rare come one to every twenty worlds */
  share: number;
  rare?: boolean;
  /** Who may have it: shared minds, everyone else, or both */
  minds?: 'only' | 'also';
  /** Fewest people, in billions */
  least: number;
  lean?: FactionKind;
  breeds?: LocalPowerKind;
  exports: string[];
  /** Told when it begins and when it has become one of the great ones */
  begin: string[];
  great: string;
  trouble: Trouble;
  /** Shared minds do not strike, vote, or buy tickets */
  mind?: { begin: string[]; trouble?: Pick<Trouble, 'name' | 'begin'> };
  hue: RGB;
}

const MILD: PlanetBiome[] = ['Savanna', 'Ocean', 'Continental', 'Tropical', 'Tundra', 'Alpine', 'Gaia', 'Arid', 'Desert', 'Arctic'];
const ANY: PlanetBiome[] = [...MILD, 'Relic', 'Tomb', 'Barren', 'BarrenCold', 'Molten', 'Toxic', 'Frozen'];
const CITY: PlanetBiome[] = [...ANY, 'Ecumenopolis'];

export const SPECIALTIES: Record<SpecialtyKind, SpecialtyDef> = {
  agri: {
    name: 'Agri-World', localNames: { Ocean: 'Fishery World', Savanna: 'Ranch World', Desert: 'Greenhouse World', Arid: 'Greenhouse World', Arctic: 'Greenhouse World', Tundra: 'Ranch World' },
    group: 'food', what: 'Mechanized farmland spans both hemispheres, with continuous staggered harvests feeding orbital grain elevators.',
    fx: { food: 0.6, ore: -0.25, industry: -0.35, calm: 0.2 }, work: { farming: 2.3, extraction: 0.5, industry: 0.45 }, on: MILD, share: 0.24, minds: 'also', least: 1, lean: 'Traditionalists', breeds: 'house',
    exports: ['Bulk grain', 'Frozen meat', 'Certified seed stock'],
    begin: ['@ converted # into a dedicated agricultural exporter. Non-essential industrial leases were bought out and relocated off-world.', 'Agricultural planners from @ zoned # exclusively for staple production. The first surplus harvest filled thirty-six bulk grain freighters.', 'Towns on # were consolidated into service hubs to clear the plains for automated harvesters. Within a generation, # was feeding four neighboring worlds of @.'],
    great: 'Ration ledgers across @ trace more than half the empire\'s staple grain back to #.',
    trouble: { name: 'Blight', begin: ['Monoculture planting left every continent on # exposed to the same fungal strain, wiping out the autumn yield.', 'A fast-spreading rust blight blackened the grain belts of # within ten days, forcing @ to impose emergency rationing across dependent systems.'], fx: { food: -0.75, prosperity: -0.08 }, deadly: 0.02, unrest: 4 },
    mind: { begin: ['@ cleared the native biosphere of # and converted its continents into nutrient-vat fields.', 'Biomass planners of @ re-engineered # entirely for bulk caloric output.'] },
    hue: [150, 190, 84],
  },
  mining: {
    name: 'Mining World', group: 'digging', what: 'Open-pit quarries and deep bore shafts dominate the crust; ore haulers run nonstop to orbital smelters.',
    fx: { ore: 0.65, energy: 0.1, food: -0.25, prosperity: -0.03 }, work: { farming: 0.6, extraction: 2.1, industry: 0.5 }, on: ANY, share: 0.2, minds: 'also', least: 0.6, lean: 'Populists', breeds: 'union',
    exports: ['Graded ore', 'Deep-core drill crews', 'Refined ingots'],
    begin: ['Geological surveys commissioned by @ rated # among the richest heavy-metal deposits in the sector.', '@ broke ground on the first open-pit strip mines on #. Night-shift floodlights and slag conveyors are visible from low orbit.', 'Survey engineers from @ sectioned the mountain belts of # into numbered extraction blocks and deployed orbital mass drivers.'],
    great: 'Naval shipyards across @ depend on steady bulk-ore shipments from # to meet annual hull quotas.',
    trouble: { name: 'Cave-in', begin: ['Deep extraction galleries on # collapsed along a fault line spanning 740 kilometers, burying three underground haulage hubs.', 'Seismic monitors on # had logged structural stress for years before the main shaft network failed, trapping shift crews and halting ore lifts.'], fx: { ore: -0.7, prosperity: -0.06 }, deadly: 0.03, unrest: 3 },
    mind: { begin: ['@ deployed strip-mining crawlers across #, dismantling whole mountain ranges for feedstock.', 'Automated surveys from @ marked # for total crustal extraction.'], trouble: { name: 'Cave-in', begin: ['Deep galleries on # collapsed along a 740-kilometer front, crushing thousands of automated rigs and severing @\'s main ore lift.'] } },
    hue: [214, 140, 72],
  },
  reactor: {
    name: 'Reactor World', localNames: { Desert: 'Solar World', Arid: 'Solar World', Savanna: 'Solar World', Molten: 'Geothermal World', Ocean: 'Tidal World' },
    group: 'digging', what: 'Reactor farms and collector arrays blanket the plains, feeding orbital capacitor banks and fuel-cell freighters.',
    fx: { energy: 0.65, food: -0.2, industry: -0.15 }, work: { farming: 0.6, extraction: 1.9, industry: 0.6 }, on: ANY, share: 0.18, minds: 'also', least: 0.6, lean: 'Technologists', breeds: 'union',
    exports: ['Charged capacitor cells', 'Enriched fuel rods', 'Reactor technicians'],
    begin: ['@ covered the flatlands of # with collector arrays and positioned relay mirrors in synchronous orbit.', 'Energy planners of @ designated # as a primary power-generation hub, routing high-capacity fuel tenders across the sector.', 'Fusion and thermal stations were built across # in modular blocks of twelve, exporting charged cells across @.'],
    great: 'A grid interruption on # forces immediate brownouts and industrial rationing across six worlds of @.',
    trouble: { name: 'Grid collapse', begin: ['A cascading coolant failure tripped a full bank of twelve reactors on #, melting down four primary cores and blacking out the export grid.', 'A containment surge on # tore through the main transmission hub, knocking orbital relays offline and triggering thermal alarms three systems away.'], fx: { energy: -0.7, food: -0.2, prosperity: -0.08 }, deadly: 0.05, unrest: 3 },
    hue: [250, 214, 92],
  },
  forge: {
    name: 'Forge World', group: 'industry', what: 'Heavy smelters and plate mills line the industrial belts beneath a permanent shroud of furnace particulate.',
    fx: { industry: 0.5, food: -0.4, ore: 0.1, prosperity: -0.03, calm: -0.2 }, goods: { alloys: 0.45, consumerGoods: -0.35 }, work: { farming: 0.35, extraction: 0.9, industry: 1.7 }, on: CITY, share: 0.18, minds: 'also', least: 2.5, lean: 'Populists', breeds: 'union',
    exports: ['Armor plate', 'Structural alloys', 'Drive housings'],
    begin: ['@ fired the first continuous-run blast furnaces on #, backed by dedicated ore shuttles from nearby belts.', 'Foundry exhaust darkened the lower atmosphere of # within its first year of full production, but the mills drew millions of skilled metalworkers from across @.', '@ rezoned the arable lowlands of # for heavy metallurgy and poured its first cruiser keel eight months later.'],
    great: 'More than half the armored hulls in the navy of @ were rolled in the foundries of #.',
    trouble: { name: 'Great strike', begin: ['Furnace crews on # executed an orderly cold shutdown across every major mill after wage cuts, halting alloy production for the first time in decades.', 'Thirty-two million foundry workers on # walked off the floor at shift change, paralyzing @\'s hull-plate deliveries until arbitration began.'], fx: { industry: -0.8, prosperity: 0.02, calm: -0.6 }, unrest: 6 },
    mind: { begin: ['@ lit the first continuous blast furnaces on # to supply its orbital yards.', '@ converted the industrial belts of # to round-the-clock alloy smelting.'], trouble: { name: 'Cold furnaces', begin: ['A control-bus corruption tripped safety interlocks across #, cooling the main foundries and stalling @\'s hull output for a generation.', 'Slag backflows choked the subterranean heat-exchangers under #, forcing @ to shut down one furnace line after another.'] } },
    hue: [255, 122, 48],
  },
  factory: {
    name: 'Factory World', group: 'industry', what: 'Automated assembly corridors turn out civilian hardware, habitat fittings, and domestic goods by the million.',
    fx: { industry: 0.3, food: -0.25, ore: -0.2, prosperity: 0.02 }, goods: { consumerGoods: 0.6, alloys: -0.2, munitions: -0.4 }, work: { farming: 0.5, extraction: 0.5, industry: 1.75 }, on: CITY, share: 0.18, least: 2.5, lean: 'Traders', breeds: 'guild',
    exports: ['Habitat fittings', 'Workwear and boots', 'Consumer electronics'],
    begin: ['Industrial planners of @ linked the fabrication districts of # into continuous cross-continental assembly corridors.', '@ consolidated its light manufacturing on #, driving down the freight-adjusted cost of consumer goods across every core system.', 'Logistics boards from @ laid out standardized factory grids across the plains of #, tied directly to orbital cargo lifts.'],
    great: 'Standard civilian hardware in nearly every settlement of @ carries the foundry stamp of #.',
    trouble: { name: 'Slump', begin: ['Orbital warehouses above # backed up with unsold inventory as colonial demand contracted, idling assembly lines province by province.', 'A credit freeze across @ canceled bulk distributor contracts, leaving # with billions of units of unsellable hardware and mass layoffs.'], fx: { industry: -0.55, prosperity: -0.12, calm: -0.3 }, unrest: 4 },
    hue: [240, 170, 120],
  },
  shipyard: {
    name: 'Shipyard World', group: 'industry', what: 'An equatorial ring of orbital drydocks circles the planet, feeding finished hulls straight into sector fleet lanes.',
    fx: { industry: 0.25, food: -0.25 }, goods: { alloys: 0.3, consumerGoods: -0.3 }, crews: 13, work: { farming: 0.5, extraction: 0.8, industry: 1.55 }, on: CITY, share: 0.06, rare: true, minds: 'also', least: 3, lean: 'Hawks', breeds: 'guild',
    exports: ['Bulk freighter hulls', 'Master shipwrights', 'Drive rigging'],
    begin: ['@ assembled an equatorial ring of orbital drydocks above #, laying the first frigate keel before the last gantry was bolted down.', 'Experienced shipwrights and zero-g welders from across @ were contracted to # to staff the new orbital slips.', 'The orbital yards above # were rated for sixty concurrent hulls; @ immediately filled every berth and queued hull sixty-one in parking orbit.'],
    great: 'Fleet logs across @ treat a hull out of # as the benchmark for weld quality and structural reliability.',
    trouble: { name: 'Dock fire', begin: ['A ruptured propellant manifold ignited across the equatorial slips above #, gutting three drydock sections before fire-suppression teams vented the ring.', 'Tether failure broke three half-assembled cruiser hulls loose above #, sending debris raining onto the surface support yards of #.'], fx: { industry: -0.6, prosperity: -0.04 }, deadly: 0.015, unrest: 2 },
    mind: { begin: ['@ constructed an automated ring of drydocks around #, turning out standardized combat and transport hulls on a fixed cycle.', 'Orbital fabrication tendrils around # assemble ships continuously, launching fresh squadrons for @ in coordinated waves.'] },
    hue: [126, 190, 240],
  },
  arsenal: {
    name: 'Arsenal World', group: 'war', what: 'Subterranean propellant plants and bunker depots store warheads, rail slugs, and munitions sorted by shelf-life.',
    fx: { industry: 0.35, food: -0.25, calm: -0.2 }, goods: { munitions: 0.75, consumerGoods: -0.4 }, crews: 4, work: { farming: 0.5, extraction: 0.8, industry: 1.6 }, on: CITY, share: 0.05, minds: 'also', least: 2, lean: 'Hawks', breeds: 'militia',
    exports: ['Guided missiles', 'Railgun ammunition', 'Ballistic armor'],
    begin: ['@ converted # into a dedicated ordnance hub, enforcing strict blast-zone perimeters and ignition bans across the southern hemisphere.', 'Munitions plants on # ran three shifts under military security, shipping sealed ordnance canisters to @\'s frontier depots.', 'Combat engineers excavated hardened storage bunkers beneath every ridge on #, and @ filled them within ten years.'],
    great: 'Every major naval campaign fought by @ has drawn its warheads and rail rounds from the depots of #.',
    trouble: { name: 'Magazine explosion', begin: ['A propellant cook-off in a deep storage gallery on # triggered sympathetic detonations across neighboring bunkers, leveling two ordnance districts.', 'A handling accident at a warhead assembly line on # set off the main reserve magazine, leaving a vitrified crater three kilometers wide.'], fx: { industry: -0.6, prosperity: -0.06 }, deadly: 0.05, unrest: 3 },
    mind: { begin: ['@ dedicated the industrial zones of # to warhead and propellant manufacture, stockpiling reserves in deep silos.', 'Hardened ordnance bunkers were bored beneath every ridge on #, and @ filled them within ten years.'] },
    hue: [210, 96, 84],
  },
  fortress: {
    name: 'Fortress World', group: 'war', what: 'Hardened command bunkers, ground-to-orbit batteries, and garrison towns anchor the system\'s defense grid.',
    fx: { industry: -0.1, food: -0.1, prosperity: -0.05, calm: 0.2 }, goods: { munitions: 0.4 }, crews: 9, guard: 0.45, work: { farming: 0.9, extraction: 0.9, industry: 0.9 }, on: CITY, share: 0.12, minds: 'also', least: 0.8, lean: 'Hawks', breeds: 'militia',
    exports: ['Veteran NCOs', 'Combat engineers', 'Defense contractors'],
    begin: ['@ fortified #, boring orbital-defense emplacements into the mountain ranges and wiring every major transit pass to central fire control.', 'Strategic planners chose # to anchor the frontier line of @, rotating active divisions through its garrison towns.', 'Universal conscription and civil-defense drills became routine on #, turning the planet into @\'s main recruitment depot.'],
    great: 'Foreign naval staff manuals flag # as a bypass target unless overwhelming siege tonnage is available.',
    trouble: { name: 'Mutiny', begin: ['After twenty months of arrears in garrison pay, the defense corps of # sealed the bunker gates and expelled the civilian governor.', 'Commanders on # refused transfer orders and turned planetary defense batteries toward orbital traffic, forcing @ into protracted truce talks.'], fx: { industry: -0.3, calm: -1.4, prosperity: -0.05 }, unrest: 7 },
    mind: { begin: ['Strategic planners of @ fortified # as a hard frontier anchor.', '@ ringed # with automated defense platforms and deep-crust artillery bunkers.'], trouble: { name: 'Deaf garrison', begin: ['Command relays on # desynchronized from @\'s central network, leaving the automated garrison firing on every approaching hull, friend or foe.'] } },
    hue: [148, 160, 120],
  },
  penal: {
    name: 'Penal World', group: 'war', what: 'A harsh, remote detention world where transport schedules and airlock controls enforce the perimeter.',
    fx: { ore: 0.4, industry: -0.15, prosperity: -0.13, calm: 0.9 }, work: { farming: 0.8, extraction: 1.7, industry: 0.6 }, on: ['Desert', 'Arid', 'Arctic', 'Tundra', 'Alpine', 'Tomb', 'Barren', 'BarrenCold', 'Molten', 'Toxic', 'Frozen'], share: 0.05, rare: true, least: 0.4, lean: 'Autonomists', breeds: 'crime',
    exports: ['Quarried stone', 'Bulk labor contracts', 'Stamped hull fittings'],
    begin: ['@ established high-security labor camps on #, shipping violent offenders first and political dissidents soon after.', 'Sentencing courts across @ replaced life imprisonment with permanent deportation to #.', 'The first convict transports landed on # with basic mining gear, prefab barracks, and an understaffed orbital guard detachment.'],
    great: 'Across @, the threat of transfer to # remains the sharpest deterrent in the penal code.',
    trouble: { name: 'Uprising', begin: ['Inmates on # overran the shuttle apron, seized the communications tower, and took the warden and administrative staff hostage.', 'A coordinated override unlocked every detention block on # during a guard rotation, triggering weeks of fighting before @ restored orbital control.'], fx: { ore: -0.6, calm: -1.6 }, deadly: 0.04, unrest: 5 },
    hue: [176, 120, 96],
  },
  market: {
    name: 'Market World', group: 'trade', what: 'Major orbital freight terminals and commodity exchanges clear bulk cargoes and credit notes around the clock.',
    fx: { industry: 0.12, prosperity: 0.07, food: -0.15, ore: -0.2 }, goods: { consumerGoods: 0.25 }, work: { farming: 0.6, extraction: 0.4, industry: 0.95 }, on: CITY, share: 0.09, least: 3, lean: 'Traders', breeds: 'guild',
    exports: ['Cleared bulk cargoes', 'Shipping futures', 'Freight brokerage'],
    begin: ['Two primary hyperlanes intersect at #, and @ built customs clearinghouses and orbital transfer yards to tax the traffic.', '@ suspended port tariffs on # for a trial fiscal year; the surge in brokerage volume convinced the treasury to make the free-trade zone permanent.', '@ expanded the orbital transfer platforms of # into a permanent commodities exchange serving the entire sector.'],
    great: 'If a cargo is not quoted on the clearing boards of #, merchants across @ treat it as unavailable.',
    trouble: { name: 'Crash', begin: ['A false convoy-loss bulletin triggered panic selling on the exchanges of #, wiping out six major shipping houses before trading could be halted.', 'Auditors on # uncovered a warehouse-receipt fraud in which the same grain reserves had been pledged as collateral seven times over.'], fx: { industry: -0.35, prosperity: -0.2, calm: -0.4 }, unrest: 5 },
    hue: [236, 196, 92],
  },
  chancery: {
    name: 'Chancery World', group: 'trade', what: 'Central ministries, appellate courts, and land registries process the permits, audits, and tax rolls of the state.',
    fx: { calm: 1, prosperity: 0.05, research: 0.3, industry: -0.25, ore: -0.3, food: -0.15 }, rule: 0.035, work: { farming: 0.7, extraction: 0.35, industry: 0.6 }, scholars: 0.03, on: CITY, share: 0.06, rare: true, least: 4, lean: 'Traditionalists', breeds: 'house',
    exports: ['Senior clerks', 'Certified audits', 'Legal codes'],
    begin: ['Overcrowded ministries in the capital led @ to relocate its courts, census bureaus, and tax registries onto #.', '@ transferred its judicial archives, cadastral maps, and civil-service colleges to #, requiring seven dedicated freighter convoys.', '@ established its central auditing directorate on #, drawing tens of thousands of clerks and jurists into its administrative districts.'],
    great: 'Administrations rise and fall in @, but the permanent civil service on # keeps the tax rolls and treaty ledgers intact.',
    trouble: { name: 'Archive fire', begin: ['An electrical fire tore through the central records vault on # for six days, destroying property deeds and citizenship registries across @.', 'A botched database migration on # corrupted decades of tax and court filings, stalling legal appeals and procurement across @ for years.'], fx: { calm: -1.8, research: -0.4 }, unrest: 4 },
    hue: [196, 176, 236],
  },
  university: {
    name: 'University World', group: 'learning', what: 'Research campuses, accelerator rings, and technical colleges occupy entire provinces, funded by state and corporate grants.',
    fx: { research: 1.7, prosperity: 0.04, industry: -0.3, ore: -0.3, food: -0.15 }, work: { farming: 0.75, extraction: 0.3, industry: 0.55 }, scholars: 0.1, on: CITY, share: 0.09, least: 2, lean: 'Technologists', breeds: 'scholars',
    exports: ['Graduate engineers', 'Technical manuals', 'Applied research'],
    begin: ['@ chartered a flagship polytechnic on # and allocated surrounding agricultural zones for future laboratories and test ranges.', 'Top scholarship cohorts from across @ were routed to #, building a dense academic belt around its original campuses.', 'Initial enrollment on # topped twelve thousand students in its first term; @ expanded the complex across an entire continent within two generations.'],
    great: 'Senior engineers, physicians, and officers across @ almost uniformly trace their credentials back to #.',
    trouble: { name: 'Schism of the faculties', begin: ['A bitter dispute over research ethics and grant control split the faculties of # into rival institutes that severed data-sharing and laboratory access.', 'Graduate fellows and junior faculty on # occupied the administration blocks for a full term over funding cuts, halting state research programs.'], fx: { research: -1.9, calm: -0.5 }, unrest: 3 },
    hue: [112, 214, 226],
  },
  hospital: {
    name: 'Hospital World', group: 'learning', what: 'Low-density clinical districts, bio-containment labs, and trauma centers treat severe injuries and exotic pathogens.',
    fx: { research: 0.5, prosperity: 0.07, calm: 0.5, industry: -0.3, ore: -0.35 }, care: 0.035, work: { farming: 0.9, extraction: 0.3, industry: 0.5 }, scholars: 0.05, on: MILD, share: 0.06, rare: true, least: 1.5, lean: 'Doves', breeds: 'hermits',
    exports: ['Trauma surgeons', 'Broad-spectrum vaccines', 'Medical prosthetics'],
    begin: ['@ designated the most isolated continent on # for quarantine clinics, trauma wards, and pharmaceutical manufacturing.', 'After a succession of colonial epidemics, @ handed governance of # to its medical corps with priority funding for vaccine development.', 'Convalescent wards established on # for fleet casualties expanded into @\'s primary civilian referral center.'],
    great: 'Medical fleets across @ route complex surgical cases and epidemic research directly to the clinics of #.',
    trouble: { name: 'Quarantine', begin: ['A mutated pathogen breached containment in an isolation ward on #, forcing @ to impose a strict orbital blockade and suspend all shuttle flights.', 'An antibiotic-resistant infection swept through the surgical wings of #, incapacitating clinical staff and cutting off external transport.'], fx: { prosperity: -0.14, calm: -0.7, research: -0.5 }, deadly: 0.07, unrest: 3 },
    hue: [236, 246, 250],
  },
  nexus: {
    name: 'Nexus World', group: 'learning', what: 'Subterranean server vaults and coolant towers occupy the crust, routing data and coordination traffic for the collective.',
    fx: { research: 2, energy: -0.15, ore: -0.2, industry: 0.1, food: -0.2 }, rule: 0.03, work: { farming: 0.6, extraction: 0.6, industry: 0.9 }, scholars: 0.08, on: CITY, share: 0.08, minds: 'only', least: 1.5,
    exports: ['Processed telemetry', 'Archive compression', 'Logic subroutines'],
    begin: ['@ buried primary processing clusters beneath the crust of #, expanding its parallel coordination capacity across neighboring systems.', 'Geothermal cooling towers rose across # as @ offloaded long-term strategic modeling onto planetary-scale processor banks.', '@ threaded superconducting conduits through the upper mantle of #, turning # into a dedicated cognitive relay hub.'],
    great: 'Strategic routing and archival retrieval across @ now pass almost entirely through the subterranean arrays of #.',
    trouble: { name: 'Feedback', begin: ['A recursive routing error trapped the primary processor clusters of # in an unresolved loop, overheating coolant lines and degrading @\'s network.', 'A corrupted optimization routine cycled through the arrays of # for decades, starving local grids and introducing chronic latency across @.'], fx: { research: -2.4, energy: -0.3 } },
    hue: [94, 234, 212],
  },
  shrine: {
    name: 'Shrine World', group: 'spirit', what: 'Pilgrim hostels, reliquaries, and monastic complexes line the transit routes from the main spaceports.',
    fx: { calm: 1.2, prosperity: 0.02, industry: -0.25, ore: -0.25 }, work: { farming: 1, extraction: 0.45, industry: 0.6 }, on: CITY, share: 0.07, rare: true, least: 1, lean: 'Faithful', breeds: 'cult',
    exports: ['Certified relics', 'Liturgical texts', 'Missionary orders'],
    begin: ['Pilgrim settlements grew around a revered burial site on # until @ chartered the entire planet as a dedicated religious sanctuary.', 'Devout travelers from across @ began making regular crossings to #; within a generation, pilgrimage traffic eclipsed every other local industry.', '@ funded grand cathedrals and orbital beacon-spires on #, turning the world into the ceremonial center of the state creed.'],
    great: 'Pilgrim liners from every province of @ queue year-round for landing slots at #.',
    trouble: { name: 'Heresy', begin: ['A reformist cleric on # published an unredacted edition of the foundational canon, sparking riots between orthodox and breakaway orders.', 'Rival monastic orders clashed on # over relic authentication and temple revenues, forcing @ to deploy peacekeepers to the pilgrim districts.'], fx: { calm: -1.8, prosperity: -0.05 }, unrest: 5 },
    hue: [255, 216, 130],
  },
  pleasure: {
    name: 'Pleasure World', localNames: { Ocean: 'Resort World', Arctic: 'Ski World', Alpine: 'Ski World' },
    group: 'spirit', what: 'Orbital casinos, coastal resorts, and low-regulation entertainment districts draw wealth from across the sector.',
    fx: { calm: 1, prosperity: 0.08, industry: -0.3, ore: -0.4, food: -0.05 }, work: { farming: 0.9, extraction: 0.25, industry: 0.5 }, on: ['Ocean', 'Tropical', 'Gaia', 'Continental', 'Savanna', 'Alpine', 'Arctic', 'Ecumenopolis'], share: 0.06, rare: true, least: 1, lean: 'Traders', breeds: 'crime',
    exports: ['Luxury hospitality', 'Entertainment charters', 'High-stakes credit'],
    begin: ['A consortium of shipping magnates from @ bought up the temperate coastlines of # and built private landing strips and resort enclaves.', '@ zoned # as a low-tax hospitality and gaming preserve to capture off-duty crew wages and foreign tourist credits.', 'Depleted mining towns on # were converted into casinos and resort complexes, generating higher tax revenues for @ than the ore ever had.'],
    great: 'Senior executives and retired officers across @ maintain permanent estates on #.',
    trouble: { name: 'Scandal', begin: ['Leaked client ledgers from a resort syndicate on # implicated senior officials across @, bringing down three ministries within a week.', 'An audit of the licensed gaming houses on # exposed decades of rigged payouts and money laundering, collapsing tourist bookings across @.'], fx: { calm: -1.6, prosperity: -0.1 }, unrest: 5 },
    hue: [250, 134, 200],
  },
  garden: {
    name: 'Garden World', group: 'spirit', what: 'A strictly regulated biosphere preserve with limited landing permits, research stations, and protected wilderness.',
    fx: { calm: 0.8, research: 0.7, prosperity: 0.07, housing: -0.45, industry: -0.4, ore: -0.4 }, work: { farming: 0.8, extraction: 0.15, industry: 0.2 }, on: ['Gaia', 'Tropical', 'Continental', 'Ocean', 'Savanna', 'Tundra', 'Alpine'], share: 0.05, rare: true, least: 0.3, lean: 'Doves', breeds: 'hermits',
    exports: ['Rare seed stock', 'Ecological surveys', 'Visitor permits'],
    begin: ['@ decommissioned the extractive sites on # and restricted permanent settlement to small orbital and research enclaves.', 'A narrow legislative vote in @ placed the intact forests and watersheds of # under permanent conservation charter.', '@ declared # a protected ecological reserve, capping population growth and banning heavy industry on the surface.'],
    great: 'Botanists and climate planners across @ use # as the baseline reference for unspoiled planetary ecology.',
    trouble: { name: 'Poachers', begin: ['Black-market shipments of protected biological specimens traced back to # exposed a network of illicit landing strips in the reserve.', 'Illegal timber and wildlife syndicates set brushfires across # to cover extraction runs, burning thousands of square kilometers of protected forest.'], fx: { calm: -0.9, research: -0.7, food: -0.1 }, unrest: 2 },
    hue: [96, 206, 130],
  },
  memorial: {
    name: 'Memorial World', group: 'spirit', what: 'Vast military cemeteries, war monuments, and archival vaults record the casualties of past campaigns.',
    fx: { calm: 1, research: 0.2, housing: -0.3, industry: -0.3, ore: -0.25 }, work: { farming: 0.9, extraction: 0.4, industry: 0.5 }, on: CITY, share: 0.04, rare: true, least: 0.3, lean: 'Doves', breeds: 'hermits',
    exports: ['Cut marble', 'Archival stonecraft', 'State funeral services'],
    begin: ['@ designated # as its central war cemetery after major fleet losses, reserving whole plains for burial grounds and casualty registries.', 'Following devastating campaigns, @ cleared the ruined districts of # for state monuments and permanent ossuaries.', 'Subsidized passenger ferries run regularly from across @ to #, carrying families to the central casualty memorials.'],
    great: 'Incoming heads of state in @ make a formal visit to the casualty vaults of # before taking office.',
    trouble: { name: 'Desecration', begin: ['Vandalism and bombings struck the oldest war monuments on #, provoking public outrage and a security crackdown across @.', 'An archival audit of the casualty registries on # uncovered thousands of falsified death certificates used to conceal forced conscription and missing prisoners.'], fx: { calm: -1.6 }, unrest: 4 },
    hue: [214, 218, 230],
  },
  hive: {
    name: 'Hive World', group: 'people', what: 'Kilometer-high habitation stacks pack billions into vertical districts with engineered air and water loops.',
    fx: { housing: 0.45, industry: 0.18, food: -0.3, prosperity: -0.07, calm: -0.4 }, crews: 6, work: { farming: 0.6, extraction: 0.7, industry: 1.4 }, on: CITY, share: 0.1, least: 6, lean: 'Populists', breeds: 'crime',
    exports: ['Contract labor', 'Military recruits', 'Refurbished electronics'],
    begin: ['With surface sprawl exhausted on #, @ approved vertical mega-blocks whose lower levels filled to capacity before the upper spires were topped out.', 'Urban planners of @ replaced surface transit grids on # with high-capacity vertical shafts and stacked residential sectors.', 'Labor migrants poured onto # from across @ for factory contracts, settling permanently in the dense tower blocks as transit fares climbed.'],
    great: 'The manpower pool of # alone exceeds the combined population of several minor neighbors of @.',
    trouble: { name: 'Tower riots', begin: ['Power rationing shut down the main lift banks on # for twenty-four hours, sparking riots that surged up the service stairwells into the upper tiers.', 'Water-reclamation surcharges hit the lower habitation blocks of # hardest, setting off violent clashes with corporate security across twelve towers.'], fx: { industry: -0.35, calm: -1, prosperity: -0.06 }, deadly: 0.02, unrest: 7 },
    hue: [186, 152, 200],
  },
  brood: {
    name: 'Brood World', group: 'people', what: 'Geothermally heated subterranean chambers incubate dense generations of specialized drones and workers.',
    fx: { housing: 0.5, food: 0.15, industry: -0.25, ore: -0.2 }, crews: 10, care: 0.03, work: { farming: 1.6, extraction: 0.6, industry: 0.5 }, on: MILD, share: 0.1, minds: 'only', least: 1,
    exports: ['Fresh cohorts', 'Structural resin', 'Nutrient paste'],
    begin: ['@ excavated warm subterranean galleries beneath # and dedicated them to high-volume cohort incubation.', 'Thermal vents on # were tapped to stabilize cavern temperatures, allowing @ to multiply its maturation cycles.', 'Surface activity on # declined as @ shifted its entire reproductive and nursery infrastructure underground.'],
    great: 'A majority of the active drones and fleet crews serving @ were matured in the caverns of #.',
    trouble: { name: 'Bad brood', begin: ['A genetic drift event in the incubation chambers of # produced a cohort unable to receive @\'s coordination signals, forcing a costly cull.', 'A parasitic mold invaded the lower nursery caverns of #, wiping out two maturation cycles before @ could sterilize the vents.'], fx: { housing: -0.5, food: -0.2 }, deadly: 0.08 },
    hue: [190, 96, 170],
  },
};
export const SPECIALTY_KINDS = Object.keys(SPECIALTIES) as SpecialtyKind[];

/** A young one is still learning its trade; a great one is known for it everywhere. */
export const DEPTHS: Record<WorldSpecialty['depth'], { word: string; by: number }> = {
  1: { word: 'Young', by: 0.55 }, 2: { word: 'Established', by: 0.85 }, 3: { word: 'Great', by: 1.15 },
};

type HasSpecialty = Pick<Planet, 'specialty'>;
/** "Fishery World" */
export const specialtyName = (kind: SpecialtyKind, biome: PlanetBiome): string => SPECIALTIES[kind].localNames?.[biome] ?? SPECIALTIES[kind].name;

/** Its work adds up in the same way as everything else about a world. */
export function eachSpecialtyEffect(p: HasSpecialty, add: (fx: Fx, by: number) => void) {
  const s = p.specialty;
  const def = s && SPECIALTIES[s.kind];
  if (!def) return;
  add(def.fx, DEPTHS[s.depth].by);
  if (s.trouble) add(def.trouble.fx, 1);
}

/** The parts that are not shared by other worlds. Nothing works while the world is in trouble. */
export function specialtyOutput(p: HasSpecialty) {
  const s = p.specialty;
  const def = s && SPECIALTIES[s.kind];
  if (!def) return undefined;
  const by = DEPTHS[s.depth].by * (s.trouble ? 0.25 : 1);
  return { goods: def.goods, by, crews: (def.crews ?? 0) * by, guard: (def.guard ?? 0) * by, care: (def.care ?? 0) * by, rule: (def.rule ?? 0) * by };
}

/** How much harder a system is to take because of the fortress worlds in it. */
export const wallsOf = (sys: StarSystem, holderId: string): number =>
  Math.max(0, ...sys.planets.map((p) => (p.colonyEmpireId === holderId ? specialtyOutput(p)?.guard ?? 0 : 0)));

export const canBe = (kind: SpecialtyKind, biome: PlanetBiome, emp: Pick<Empire, 'authority'> | undefined): boolean => {
  const { on, minds } = SPECIALTIES[kind];
  return on.includes(biome) && (emp?.authority === 'Gestalt' ? minds !== undefined : minds !== 'only');
};

/** What it gives beyond the common effects, in words. */
export function specialtyExtras(kind: SpecialtyKind, depth: WorldSpecialty['depth']): string[] {
  const { goods = {}, crews, guard, care, rule } = SPECIALTIES[kind];
  const by = DEPTHS[depth].by;
  const pct = (n: number, word: string) => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n * by * 100))}% ${word}`;
  return [
    ...(goods.alloys ? [pct(goods.alloys, 'alloys')] : []),
    ...(goods.consumerGoods ? [pct(goods.consumerGoods, 'consumer goods')] : []),
    ...(goods.munitions ? [pct(goods.munitions, 'munitions')] : []),
    ...(crews ? [`+${Math.round(crews * by)} naval capacity`] : []),
    ...(guard ? [pct(guard, 'strength when its system is attacked')] : []),
    ...(care ? ['more births across its nation'] : []),
    ...(rule ? ['a better-run nation'] : []),
  ];
}
