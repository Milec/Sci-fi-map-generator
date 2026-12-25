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
    group: 'food', what: 'Fields from pole to pole, and a harvest in progress on one side or the other at all times.',
    fx: { food: 0.6, ore: -0.25, industry: -0.35, calm: 0.2 }, work: { farming: 2.3, extraction: 0.5, industry: 0.45 }, on: MILD, share: 0.24, minds: 'also', least: 1, lean: 'Traditionalists', breeds: 'house',
    exports: ['Grain, by the million tonnes', 'Frozen meat', 'Flour and seed'],
    begin: ['@ gave # over to food from coast to coast. Whoever did not want to farm was given a ticket.', 'The planners of @ set # aside for food and nothing else. The first harvest filled forty ships.', 'Towns on # were moved out of the way of the harvest. @ fed four other worlds from it within a generation.'],
    great: 'It is said that every meal in @ began on #.',
    trouble: { name: 'Blight', begin: ['Everything grown on # was of the same strain, so one disease was enough for all of it.', 'The harvest on # turned gray in a single week. Granaries across @ were locked the week after.'], fx: { food: -0.75, prosperity: -0.08 }, deadly: 0.02, unrest: 4 },
    mind: { begin: ['@ grew hungry, and # became its stomach.', 'Everything that lived on # was replaced with something that @ could eat.'] },
    hue: [150, 190, 84],
  },
  mining: {
    name: 'Mining World', group: 'digging', what: 'More of it is hole than hill by now. The night shift has not seen the star in years.',
    fx: { ore: 0.65, energy: 0.1, food: -0.25, prosperity: -0.03 }, work: { farming: 0.6, extraction: 2.1, industry: 0.5 }, on: ANY, share: 0.2, minds: 'also', least: 0.6, lean: 'Populists', breeds: 'union',
    exports: ['Ore, washed and graded', 'Drill crews', 'Ingots'],
    begin: ['Survey teams from @ found that # was worth more in pieces.', '@ opened the first of the great pits on #. The lights of the machines can be seen from orbit.', 'The mountains of # were given numbers instead of names. @ began with number one.'],
    great: 'There are maps of @ that show # as a hole, and miners who find this funny.',
    trouble: { name: 'Cave-in', begin: ['The deepest galleries on # fell in along a front of nine hundred kilometers.', 'Miners on # had reported the noises for years. The ground answered before the inspectors did.'], fx: { ore: -0.7, prosperity: -0.06 }, deadly: 0.03, unrest: 3 },
    mind: { begin: ['@ began to take # apart, starting with the mountains.', 'Survey drones of @ found that # was worth more in pieces.'], trouble: { name: 'Cave-in', begin: ['The deepest galleries on # fell in along a front of nine hundred kilometers. @ felt the diggers stop, all at once.'] } },
    hue: [214, 140, 72],
  },
  reactor: {
    name: 'Reactor World', localNames: { Desert: 'Solar World', Arid: 'Solar World', Savanna: 'Solar World', Molten: 'Geothermal World', Ocean: 'Tidal World' },
    group: 'digging', what: 'Collectors cover the plains, and the hum can be felt through the soles of one\'s shoes.',
    fx: { energy: 0.65, food: -0.2, industry: -0.15 }, work: { farming: 0.6, extraction: 1.9, industry: 0.6 }, on: ANY, share: 0.18, minds: 'also', least: 0.6, lean: 'Technologists', breeds: 'union',
    exports: ['Charged cells', 'Fuel rods', 'Engineers who do not startle'],
    begin: ['@ paved the plains of # with collectors and hung more of them in orbit.', 'The grid of @ found a new center on #. Birds learned to go around it.', 'Power stations went up on # in rows of twelve. @ told the neighbors that the glow was decorative.'],
    great: 'When # blinks, the lamps go out on nine worlds of @.',
    trouble: { name: 'Grid collapse', begin: ['A row of twelve power stations on # became a row of eleven, and then of none.', 'The grid on # failed upward. Sensors three systems away recorded the flash.'], fx: { energy: -0.7, food: -0.2, prosperity: -0.08 }, deadly: 0.05, unrest: 3 },
    hue: [250, 214, 92],
  },
  forge: {
    name: 'Forge World', group: 'industry', what: 'Furnaces the size of towns, under a sky that has not been blue for generations.',
    fx: { industry: 0.5, food: -0.4, ore: 0.1, prosperity: -0.03, calm: -0.2 }, goods: { alloys: 0.45, consumerGoods: -0.35 }, work: { farming: 0.35, extraction: 0.9, industry: 1.7 }, on: CITY, share: 0.18, minds: 'also', least: 2.5, lean: 'Populists', breeds: 'union',
    exports: ['Hull plate', 'Steel, still warm', 'Engine blocks'],
    begin: ['@ lit the first of the great furnaces on #. They are never meant to go out.', 'Smoke from the new foundries of @ closed over # in the first year. Nobody has seen the sun there since, but everybody has work.', 'The farms of # were bought up and paved. @ poured its first hull there eight months later.'],
    great: 'Half the ships of @ were a river of light on # before they were anything else.',
    trouble: { name: 'Great strike', begin: ['The furnaces on # went cold for the first time in living memory. The workers had turned them off, politely, one by one.', 'Forty million workers on # sat down at noon. @ had not known that there was a word for it.'], fx: { industry: -0.8, prosperity: 0.02, calm: -0.6 }, unrest: 6 },
    mind: { begin: ['@ lit the first of the great furnaces on #. They are never meant to go out.', '@ needed more bodies and more ships, so # was given over to fire.'], trouble: { name: 'Cold furnaces', begin: ['The furnaces on # went cold, and for a generation @ could not find the part of itself that had turned them off.', 'Slag closed the channels under #, and the great furnaces choked one after another.'] } },
    hue: [255, 122, 48],
  },
  factory: {
    name: 'Factory World', group: 'industry', what: 'Everything in the average kitchen was made here, along with the kitchen.',
    fx: { industry: 0.3, food: -0.25, ore: -0.2, prosperity: 0.02 }, goods: { consumerGoods: 0.6, alloys: -0.2, munitions: -0.4 }, work: { farming: 0.5, extraction: 0.5, industry: 1.75 }, on: CITY, share: 0.18, least: 2.5, lean: 'Traders', breeds: 'guild',
    exports: ['Kitchens, complete', 'Shoes', 'Small appliances, by the shipload'],
    begin: ['The workshops of # were joined into one assembly line. @ measured it in time zones.', '@ moved its light industry to #, and the price of shoes fell on every world it owns.', 'Planners from @ drew a grid across the plains of # and put a factory in every square.'],
    great: 'Nearly every home in @ holds something stamped with the name of #.',
    trouble: { name: 'Slump', begin: ['Warehouses on # filled up and stayed full. The lines stopped a province at a time.', 'Tastes changed across @, and # had made nine billion of the wrong lamp.'], fx: { industry: -0.55, prosperity: -0.12, calm: -0.3 }, unrest: 4 },
    hue: [240, 170, 120],
  },
  shipyard: {
    name: 'Shipyard World', group: 'industry', what: 'A crown of docks hangs above the equator, and the towns below set their clocks by launches.',
    fx: { industry: 0.25, food: -0.25 }, goods: { alloys: 0.3, consumerGoods: -0.3 }, crews: 13, work: { farming: 0.5, extraction: 0.8, industry: 1.55 }, on: CITY, share: 0.06, rare: true, minds: 'also', least: 3, lean: 'Hawks', breeds: 'guild',
    exports: ['Hulls, unnamed', 'Shipwrights', 'Rigging'],
    begin: ['@ hung its new docks in a ring around #. The first keel was laid before the paint was dry.', 'Shipwrights from every world of @ were brought to # and told to bring their tools.', 'The slips above # were built to hold sixty hulls at a time. @ ordered sixty-one.'],
    great: 'Captains of @ touch the hull and say the name of # before a jump.',
    trouble: { name: 'Dock fire', begin: ['A coolant line parted in the docks above #, and the fire went round the planet in an afternoon.', 'Three finished hulls broke loose above # and came down on the yards below.'], fx: { industry: -0.6, prosperity: -0.04 }, deadly: 0.015, unrest: 2 },
    mind: { begin: ['@ hung its new docks in a ring around #. Nothing that is built there has a name.', 'The docks above # were grown rather than built. @ launches from them in flocks.'] },
    hue: [126, 190, 240],
  },
  arsenal: {
    name: 'Arsenal World', group: 'war', what: 'Shells, missiles, and mines, stacked by the date on which they stop being safe.',
    fx: { industry: 0.35, food: -0.25, calm: -0.2 }, goods: { munitions: 0.75, consumerGoods: -0.4 }, crews: 4, work: { farming: 0.5, extraction: 0.8, industry: 1.6 }, on: CITY, share: 0.05, minds: 'also', least: 2, lean: 'Hawks', breeds: 'militia',
    exports: ['Missiles, dated', 'Ammunition', 'Surplus helmets'],
    begin: ['@ gave # over to munitions. Smoking was banned across the whole southern hemisphere.', 'The plants on # worked three shifts for the armies of @, and nobody there asked what the numbers were for.', 'Bunkers were dug under every hill on #. @ filled them within ten years.'],
    great: 'No war of @ has been fought without something that was made on #.',
    trouble: { name: 'Magazine explosion', begin: ['One of the deep magazines on # went off, and took its neighbors along.', 'Somebody dropped something on #. The crater has a lake in it now.'], fx: { industry: -0.6, prosperity: -0.06 }, deadly: 0.05, unrest: 3 },
    mind: { begin: ['@ filled # with things that burst. The neighbors were not told, and guessed.', 'Bunkers were dug under every hill on #. @ filled them within ten years.'] },
    hue: [210, 96, 84],
  },
  fortress: {
    name: 'Fortress World', group: 'war', what: 'The mountains are hollow, and most of them are armed.',
    fx: { industry: -0.1, food: -0.1, prosperity: -0.05, calm: 0.2 }, goods: { munitions: 0.4 }, crews: 9, guard: 0.45, work: { farming: 0.9, extraction: 0.9, industry: 0.9 }, on: CITY, share: 0.12, minds: 'also', least: 0.8, lean: 'Hawks', breeds: 'militia',
    exports: ['Sergeants', 'Marching songs', 'Drill instructors'],
    begin: ['@ dug in on #. Every pass has a gate, and every gate has a gun.', 'The border had to be held somewhere, and @ chose #.', 'Children on # learn to field-strip a rifle before long division. @ considers this a saving.'],
    great: 'Invaders\' charts mark # with a note: go around.',
    trouble: { name: 'Mutiny', begin: ['The garrison of # had not been paid in two years. It closed the gates with the governor on the outside.', 'The guns of # were turned inward for a season. @ negotiated by loudspeaker.'], fx: { industry: -0.3, calm: -1.4, prosperity: -0.05 }, unrest: 7 },
    mind: { begin: ['The border had to be held somewhere, and @ chose #.', '@ grew a shell around #, with teeth on the outside.'], trouble: { name: 'Deaf garrison', begin: ['The garrison of # stopped listening to @. It went on defending the planet, now from everyone.'] } },
    hue: [148, 160, 120],
  },
  penal: {
    name: 'Penal World', group: 'war', what: 'There are no walls. There is nowhere to go.',
    fx: { ore: 0.4, industry: -0.15, prosperity: -0.13, calm: 0.9 }, work: { farming: 0.8, extraction: 1.7, industry: 0.6 }, on: ['Desert', 'Arid', 'Arctic', 'Tundra', 'Alpine', 'Tomb', 'Barren', 'BarrenCold', 'Molten', 'Toxic', 'Frozen'], share: 0.05, rare: true, least: 0.4, lean: 'Autonomists', breeds: 'crime',
    exports: ['Cut stone', 'Tattoo artists', 'Number plates'],
    begin: ['@ began to send its convicts to #, and before long its critics.', 'The courts of @ no longer say "life". They say "#".', 'The first ship of prisoners landed on # with tools, seed, and a guard who was also a prisoner.'],
    great: 'Parents across @ use the name of # to end arguments.',
    trouble: { name: 'Uprising', begin: ['The prisoners of # took the landing field, then the radio, then the governor.', 'Every cell on # opened at the same minute. @ is still looking for whoever held the key.'], fx: { ore: -0.6, calm: -1.6 }, deadly: 0.04, unrest: 5 },
    hue: [176, 120, 96],
  },
  market: {
    name: 'Market World', group: 'trade', what: 'Nine landing fields and one price list, which changes every hour.',
    fx: { industry: 0.12, prosperity: 0.07, food: -0.15, ore: -0.2 }, goods: { consumerGoods: 0.25 }, work: { farming: 0.6, extraction: 0.4, industry: 0.95 }, on: CITY, share: 0.09, least: 3, lean: 'Traders', breeds: 'guild',
    exports: ['Anything, at a price', 'Contracts', 'Brokers'],
    begin: ['Two trade lanes cross at #, and @ built the scales there.', 'Tariffs on # were abolished for one summer. @ noticed the receipts and never brought them back.', 'The fairgrounds of # were roofed over by @ and have not closed since.'],
    great: 'If # does not sell it, the merchants of @ will tell you that it does not exist.',
    trouble: { name: 'Crash', begin: ['A rumor crossed the trading floor of # at breakfast. By dinner there was no trading floor.', 'It turned out that the same grain on # had been sold eleven times.'], fx: { industry: -0.35, prosperity: -0.2, calm: -0.4 }, unrest: 5 },
    hue: [236, 196, 92],
  },
  chancery: {
    name: 'Chancery World', group: 'trade', what: 'Every permit, deed, and complaint in the nation ends up here, and some come out again.',
    fx: { calm: 1, prosperity: 0.05, research: 0.3, industry: -0.25, ore: -0.3, food: -0.15 }, rule: 0.035, work: { farming: 0.7, extraction: 0.35, industry: 0.6 }, scholars: 0.03, on: CITY, share: 0.06, rare: true, least: 4, lean: 'Traditionalists', breeds: 'house',
    exports: ['Clerks', 'Rubber stamps', 'Precedents'],
    begin: ['The capital of @ had run out of shelves, so the government was moved to # a ministry at a time.', '@ sent its judges, clerks, and maps to #. The paper alone took nine ships.', 'An office of @ was opened on # to count the other offices.'],
    great: 'Rulers of @ come and go. The third floor on # remembers all of them.',
    trouble: { name: 'Archive fire', begin: ['The central archive on # burned for eleven days. For a year nobody in @ could prove who they were.', 'The filing system on # was replaced. No one in @ has been able to find the old one, or anything else.'], fx: { calm: -1.8, research: -0.4 }, unrest: 4 },
    hue: [196, 176, 236],
  },
  university: {
    name: 'University World', group: 'learning', what: 'Four faculties to a continent, and a war over parking that is older than most nations.',
    fx: { research: 1.7, prosperity: 0.04, industry: -0.3, ore: -0.3, food: -0.15 }, work: { farming: 0.75, extraction: 0.3, industry: 0.55 }, scholars: 0.1, on: CITY, share: 0.09, least: 2, lean: 'Technologists', breeds: 'scholars',
    exports: ['Doctorates', 'Textbooks, revised yearly', 'Theories'],
    begin: ['@ endowed a university on # and forgot to say where the campus ended.', 'The brightest children of @ were sent to #, and most of them stayed to argue.', 'The first lecture on # drew nine thousand listeners. @ built a second hall, then a continent of them.'],
    great: 'Anyone who knows anything in @ learned it on #, or from someone who did.',
    trouble: { name: 'Schism of the faculties', begin: ['Two schools on # stopped sharing a library, then data, and at last a hemisphere.', 'Students on # occupied the lecture halls and gave better lectures.'], fx: { research: -1.9, calm: -0.5 }, unrest: 3 },
    hue: [112, 214, 226],
  },
  hospital: {
    name: 'Hospital World', group: 'learning', what: 'White wards under quiet skies. Ships with yellow lamps have the right of way.',
    fx: { research: 0.5, prosperity: 0.07, calm: 0.5, industry: -0.3, ore: -0.35 }, care: 0.035, work: { farming: 0.9, extraction: 0.3, industry: 0.5 }, scholars: 0.05, on: MILD, share: 0.06, rare: true, least: 1.5, lean: 'Doves', breeds: 'hermits',
    exports: ['Surgeons', 'Vaccines', 'Second opinions'],
    begin: ['@ bought the quietest continent on # and filled it with beds.', 'After one plague too many, @ gave # to its doctors and asked them what they needed.', 'The convalescent homes on # took in the wounded of @, and then everyone else.'],
    great: 'More citizens of @ were born on # than can say where it is.',
    trouble: { name: 'Quarantine', begin: ['Something got out of a ward on #. The yellow lamps were turned off, and nobody was allowed to land or leave.', 'The patients of # stopped getting better. Then the doctors stopped getting better.'], fx: { prosperity: -0.14, calm: -0.7, research: -0.5 }, deadly: 0.07, unrest: 3 },
    hue: [236, 246, 250],
  },
  nexus: {
    name: 'Nexus World', group: 'learning', what: 'The crust has been replaced with something that thinks.',
    fx: { research: 2, energy: -0.15, ore: -0.2, industry: 0.1, food: -0.2 }, rule: 0.03, work: { farming: 0.6, extraction: 0.6, industry: 0.9 }, scholars: 0.08, on: CITY, share: 0.08, minds: 'only', least: 1.5,
    exports: ['Answers', 'Compressed centuries', 'Spare thoughts'],
    begin: ['@ moved a part of itself into the ground of # and found that it could think two things at once.', 'Cooling towers rose all over #. @ describes the change as remembering more.', '@ laid circuits through # to the depth of the mantle. The mountains are warm to the touch.'],
    great: '@ no longer says that it is thinking about something. It says that # is.',
    trouble: { name: 'Feedback', begin: ['# asked itself a question and could not stop answering.', 'One wrong thought went round # for thirty years. @ heard it as a hum.'], fx: { research: -2.4, energy: -0.3 } },
    hue: [94, 234, 212],
  },
  shrine: {
    name: 'Shrine World', group: 'spirit', what: 'One pilgrim in every four has walked the last stretch barefoot, and the shops sell bandages.',
    fx: { calm: 1.2, prosperity: 0.02, industry: -0.25, ore: -0.25 }, work: { farming: 1, extraction: 0.45, industry: 0.6 }, on: CITY, share: 0.07, rare: true, least: 1, lean: 'Faithful', breeds: 'cult',
    exports: ['Relics, some genuine', 'Candles', 'Preachers'],
    begin: ['A saint was buried on #, and then a city grew around the grave. @ gave it a planet to grow into.', 'The faithful of @ began to travel to #. Within a lifetime there was no other reason to go there.', 'Bells were cast on # that can be heard from orbit, with the right equipment. @ sells the equipment.'],
    great: 'Believers in @ sleep with their feet away from #.',
    trouble: { name: 'Heresy', begin: ['A preacher on # read the oldest text aloud, including the part that is usually left out.', 'Two processions met on a bridge on #, each carrying the only true relic.'], fx: { calm: -1.8, prosperity: -0.05 }, unrest: 5 },
    hue: [255, 216, 130],
  },
  pleasure: {
    name: 'Pleasure World', localNames: { Ocean: 'Resort World', Arctic: 'Ski World', Alpine: 'Ski World' },
    group: 'spirit', what: 'Nobody has ever left on the day they planned to.',
    fx: { calm: 1, prosperity: 0.08, industry: -0.3, ore: -0.4, food: -0.05 }, work: { farming: 0.9, extraction: 0.25, industry: 0.5 }, on: ['Ocean', 'Tropical', 'Gaia', 'Continental', 'Savanna', 'Alpine', 'Arctic', 'Ecumenopolis'], share: 0.06, rare: true, least: 1, lean: 'Traders', breeds: 'crime',
    exports: ['Souvenirs', 'Dancers', 'Regret'],
    begin: ['The beaches of # were bought by nine families from @, who regretted telling their friends.', '@ declared the whole of # a holiday. The clocks there have no hands.', 'The last mine on # was turned into a casino. @ earned more from it that way.'],
    great: 'The rich of @ die on #, having gone for the weekend.',
    trouble: { name: 'Scandal', begin: ['A guest list from # was published across @. Three ministries fell on the same afternoon.', 'The games on # had been honest for centuries, and then someone checked.'], fx: { calm: -1.6, prosperity: -0.1 }, unrest: 5 },
    hue: [250, 134, 200],
  },
  garden: {
    name: 'Garden World', group: 'spirit', what: 'Visitors are counted in, counted out, and asked to walk on the paths.',
    fx: { calm: 0.8, research: 0.7, prosperity: 0.07, housing: -0.45, industry: -0.4, ore: -0.4 }, work: { farming: 0.8, extraction: 0.15, industry: 0.2 }, on: ['Gaia', 'Tropical', 'Continental', 'Ocean', 'Savanna', 'Tundra', 'Alpine'], share: 0.05, rare: true, least: 0.3, lean: 'Doves', breeds: 'hermits',
    exports: ['Seeds', 'Birdsong, recorded', 'Licenses to visit'],
    begin: ['@ closed the mines of # and let the roads grow over.', 'A single vote in @ saved the forests of #. The one who cast it has a tree there.', '@ drew a line around the whole of # and wrote "leave this alone" on it, in law.'],
    great: 'When people in @ say "before", they mean something that looks like #.',
    trouble: { name: 'Poachers', begin: ['Something with a tusk was seen on the black market of @, and it could only have come from #.', 'Fires were set on # to drive the herds. They drove everything.'], fx: { calm: -0.9, research: -0.7, food: -0.1 }, unrest: 2 },
    hue: [96, 206, 130],
  },
  memorial: {
    name: 'Memorial World', group: 'spirit', what: 'White stones to the horizon, each with a name, and room left for more.',
    fx: { calm: 1, research: 0.2, housing: -0.3, industry: -0.3, ore: -0.25 }, work: { farming: 0.9, extraction: 0.4, industry: 0.5 }, on: CITY, share: 0.04, rare: true, least: 0.3, lean: 'Doves', breeds: 'hermits',
    exports: ['White marble', 'Stonecutters', 'Silence'],
    begin: ['@ buried its dead on # until there was nothing else there.', 'The bones of too many people lay under # to build on it. @ planted grass and began to carve names.', 'Every family in @ has someone on #. The ships there are free, and quiet.'],
    great: 'Heads of state in @ are taken to # once, before they are allowed to sign anything.',
    trouble: { name: 'Desecration', begin: ['Somebody took a hammer to the stones on #, and started with the oldest.', 'A survey of the graves on # found that several thousand of the names were still alive, and angry.'], fx: { calm: -1.6 }, unrest: 4 },
    hue: [214, 218, 230],
  },
  hive: {
    name: 'Hive World', group: 'people', what: 'Towers with their own weather. Many people here have never met a floor that was not also a ceiling.',
    fx: { housing: 0.45, industry: 0.18, food: -0.3, prosperity: -0.07, calm: -0.4 }, crews: 6, work: { farming: 0.6, extraction: 0.7, industry: 1.4 }, on: CITY, share: 0.1, least: 6, lean: 'Populists', breeds: 'crime',
    exports: ['People, with a suitcase each', 'Recruits', 'Slang'],
    begin: ['# was full, so @ built upward. The first tower was full before it was finished.', 'The planners of @ stopped drawing streets on # and began to draw shafts.', 'Migrants from all over @ came to # for one year, and their great-grandchildren are still saving for the ticket back.'],
    great: 'If # were a nation of its own, @ would be afraid of it.',
    trouble: { name: 'Tower riots', begin: ['The lifts on # stopped for a day. The people from below took the stairs, and brought tools.', 'Water on # was sold by the floor, until the lower floors came up to talk about it.'], fx: { industry: -0.35, calm: -1, prosperity: -0.06 }, deadly: 0.02, unrest: 7 },
    hue: [186, 152, 200],
  },
  brood: {
    name: 'Brood World', group: 'people', what: 'Warm, dark, and never quite still.',
    fx: { housing: 0.5, food: 0.15, industry: -0.25, ore: -0.2 }, crews: 10, care: 0.03, work: { farming: 1.6, extraction: 0.6, industry: 0.5 }, on: MILD, share: 0.1, minds: 'only', least: 1,
    exports: ['More of itself', 'Resin', 'Royal jelly'],
    begin: ['@ hollowed out # and filled the hollows with young.', 'The soil of # was warmed by a few degrees. @ began to lay.', 'Nothing walks on the surface of # any more. @ is all underneath.'],
    great: 'Most of what @ is now was once small, and on #.',
    trouble: { name: 'Bad brood', begin: ['A generation hatched on # that could not hear @. It lasted for one season.', 'Fungus took the lower chambers of #. @ felt it as a toothache.'], fx: { housing: -0.5, food: -0.2 }, deadly: 0.08 },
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
