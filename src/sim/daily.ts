import type { Archetype, Crop, CultureId, Empire, GalaxyData, Language, Niche, Planet, Species } from '../types/galaxy';
import { calendarOf, dateAt, type Calendar } from './astronomy';
import { CLIMATES } from './species';
import { shortNationName } from './narrative';
import { hashString, PRNG } from './prng';
import { upper } from './util';
import { wordFor } from './tongue';

/**
 * How ordinary people live: what they build with, eat, wear, sing, read, and play. Nothing here is
 * stored. It follows from the climate a people settled in, the crop that feeds them, the bodies they
 * have, their faith, and the culture their language carries, so it changes when those do.
 */

export type HabitKey = 'building' | 'food' | 'drink' | 'dress' | 'music' | 'letters' | 'sport' | 'manners';
export interface Habit { key: HabitKey; label: string; text: string; why?: string }
const LABELS: Record<HabitKey, string> = { building: 'Building', food: 'Food', drink: 'Drink', dress: 'Dress', music: 'Music', letters: 'Writing and stage', sport: 'Sport', manners: 'Manners' };
const KEYS = Object.keys(LABELS) as HabitKey[];
export const HABIT_LABELS = KEYS.map((k) => LABELS[k]);

type Climate = 'dry' | 'wet' | 'cold';
/** Texts say `{crop}` for whatever the people grow, and `|` separates choices */
const EARTH: Record<CultureId, Record<HabitKey, string>> = {
  roman: {
    building: 'Round arches and concrete domes around a colonnaded square|Tenements five floors high, with shops below and a courtyard fountain', food: 'Flat loaves and porridge of {crop}, sharpened with fermented fish sauce', drink: 'Watered wine, warm and spiced in winter',
    dress: 'A belted tunic, with a heavy draped cloak for anyone who holds office', music: 'Bronze horns, water organs, and double pipes', letters: 'Speeches, letters written to be published, and biting satires', sport: 'Chariot racing between four colored teams', manners: 'Clients call on their patron each morning to ask after the household',
  },
  greek: {
    building: 'Marble colonnades under low gables, painted in bright colors', food: 'Flat cakes of {crop} with olives, cheese, and grilled fish', drink: 'Wine cut with three parts water, since drinking it neat is thought crude', dress: 'A pinned and pleated robe, with a short cloak for riders',
    music: 'Lyre and reed pipe, with choruses that dance as they sing', letters: 'Tragedies in sets of three, and arguments written as conversations', sport: 'Foot races, wrestling, and discus contested for ceremonial wreaths', manners: 'Guests recline, and each must add something to the talk in turn',
  },
  russian: {
    building: 'Log houses with carved window frames, below churches with onion domes', food: 'Dark {crop} bread, beet soup, and filled dumplings', drink: 'Tea from a shared metal urn, and clear spirits for toasts', dress: 'Embroidered shirts under long felt or fur coats',
    music: 'Deep unaccompanied choirs, and lutes with three strings', letters: 'Long realist novels focused on land, inheritance, and family conflict', sport: 'Wrestling on ice, and chess in every park', manners: 'Nothing is handed over a threshold, and shoes come off at the door',
  },
  norse: {
    building: 'Long timber halls with turf roofs and a fire down the middle', food: 'Dried fish, soured milk, and flatbread of {crop}', drink: 'Mead and thin ale, passed along in a horn', dress: 'Wool tunics and fur-lined cloaks fastened with one large brooch', music: 'Bone flutes, plucked lyres, and long verses half spoken',
    letters: 'Plain prose sagas of feuds, voyages, and lawsuits', sport: 'Belt wrestling, and a board game about a king under siege', manners: 'Formal boasts and pledges are made at feasts and held as binding',
  },
  german: {
    building: 'Timber-framed houses with steep tiled roofs and painted fronts', food: 'Dense {crop} bread, sausages, and pickled cabbage', drink: 'Beer, brewed under a purity law older than the state', dress: 'Leather, loden wool, and a hat that shows the wearer’s district', music: 'Brass bands, organs, and song cycles for one voice', letters: 'Collected regional folk narratives and systematic philosophical treatises',
    sport: 'Target shooting clubs and gymnastics', manners: 'Strict punctuality is expected at both civic and private appointments',
  },
  welsh: {
    building: 'Slate-roofed stone cottages in rows along the valley side', food: 'Leek broth, salt mutton, and griddle cakes of {crop}', drink: 'Cider, and strong tea at all hours', dress: 'Striped flannel and tall black hats on feast days', music: 'Triple harp and choirs in close harmony', letters: 'Strict-meter verse, judged each year for a carved chair',
    sport: 'A rough ball game between neighboring parishes', manners: 'Newcomers are routinely asked their family district during introductions',
  },
  egyptian: {
    building: 'Sloping walls and lotus-topped columns, set square to the sunrise', food: 'Sour {crop} loaves with onions, river fish, and dates', drink: 'Thick beer through a straw', dress: 'Pleated white linen, a broad collar of beads, and dark eye paint', music: 'Rattles, harps, and clapping', letters: 'Wisdom written as advice to a son, and guidebooks for the dead', sport: 'Stick fighting from boats', manners: 'Speaking ill of the dead is taboo, as ancestral spirits are held to remain present',
  },
  persian: {
    building: 'Domed halls tiled in blue, around a garden cut in four by water', food: 'Steamed {crop} with a prized crust, sour fruit, and herbs', drink: 'Sherbet cooled with stored winter ice', dress: 'Long fitted coats over trousers, with a sash', music: 'Long-necked lutes and improvised song', letters: 'Epics of kings, and quatrains about wine and time', sport: 'Polo, and strength training to a drum', manners: 'Polite convention requires declining an offer twice before accepting',
  },
  arabic: {
    building: 'Whitewashed houses turned inward on a courtyard, with screened balconies', food: 'Flatbread of {crop}, spiced stews, and dates to break any fast', drink: 'Bitter coffee poured in thimble cups', dress: 'Loose robes and a wrapped head cloth', music: 'Oud and hand drum, in scales with quarter steps', letters: 'Praise poems and tales nested inside tales', sport: 'Races on long-legged mounts, and falconry', manners: 'Coffee is refilled until the guest tilts the cup',
  },
  turkish: {
    building: 'Wide lead-covered domes beside slim towers, and houses with jutting upper floors', food: 'Grilled skewers, yogurt, and layered pastries of {crop}', drink: 'Thick coffee, with a fortune read in the grounds', dress: 'Baggy trousers, a short vest, and a sash', music: 'Marching bands of drum and shawm', letters: 'Shadow plays with two quarreling heroes', sport: 'Oil wrestling', manners: 'Elders’ hands are kissed and touched to the forehead',
  },
  mongol: {
    building: 'Round felt tents, and cities laid out as if they were camps', food: 'Boiled meat, dried curds, and fried {crop} dough', drink: 'Fermented milk and salted tea', dress: 'A long sashed robe with a high collar, and boots with turned-up toes', music: 'Throat singing and horsehead fiddles', letters: 'Memorized epics, recited over several nights', sport: 'Wrestling, archery, and long-distance racing, all in one week', manners: 'Stepping on a threshold or pointing a blade toward the hearth is strictly avoided',
  },
  indian: {
    building: 'Carved stone towers and stepped wells', food: 'Lentils, spiced vegetables, and {crop} served on a leaf', drink: 'Milk tea boiled with spice, and salted buttermilk', dress: 'One long unstitched cloth, wrapped in a way that names the region', music: 'Sitars and paired drums, with pieces set to an hour of the day', letters: 'Verse epics retold in every village, and grammars', sport: 'Kabaddi, and a board game that became chess', manners: 'Palms are pressed together, and food is passed with the right hand',
  },
  chinese: {
    building: 'Timber halls on raised terraces, with upswept tiled roofs, facing south', food: 'Steamed {crop}, noodles, and many small shared dishes', drink: 'Tea, graded by hill and by season', dress: 'Crossed-collar silk robes, whose colors show rank', music: 'Seven-stringed zithers and opera with painted faces', letters: 'Short poems of parting, and long novels of outlaws and ministers', sport: 'Kickball, and a board game of surrounded stones', manners: 'Gifts and cards are given and taken with both hands',
  },
  japanese: {
    building: 'Wood and paper houses with sliding walls and a small framed garden', food: 'Short-grained {crop}, pickles, raw fish, and broth', drink: 'Powdered green tea, prepared as a ceremony', dress: 'A wrapped robe tied with a wide sash, patterned for the season', music: 'Bamboo flutes, lutes, and large drums', letters: 'Seventeen-syllable poems and court diaries', sport: 'Ring wrestling, with salt thrown before each bout', manners: 'Depth of bow is measured by rank, and gifts are opened later',
  },
  maori: {
    building: 'Carved meeting houses, whose ridge beam is the spine of an ancestor', food: 'Root crops and {crop} steamed in an earth oven', drink: 'Spring water, and tea of bitter leaves', dress: 'Cloaks woven of flax and feathers, and tattoos that tell descent', music: 'Chants with a stamped rhythm, and flutes played by the nose', letters: 'Genealogies recited from memory for hours', sport: 'Canoe races, and a fast game with a woven ball', manners: 'Foreheads and noses are pressed together to share breath',
  },
  nahua: {
    building: 'Stepped pyramids, plazas, and gardens floating on the lake', food: 'Flat cakes of {crop} with beans, chili, and squash', drink: 'Bitter foamed cocoa, kept for guests and heroes', dress: 'Knotted cotton cloaks and feather headdresses', music: 'Upright drums, conch shells, and clay whistles', letters: 'Painted folding books, and poems on how briefly flowers last', sport: 'A rubber ball kept up with the hips', manners: 'A guest touches the ground and then the lips',
  },
  andean: {
    building: 'Walls of fitted stone with no mortar, on terraces cut into the slope', food: 'Freeze-dried roots, {crop} stew, and roasted meat', drink: 'Cloudy beer, with the first sip poured on the ground', dress: 'Tunics woven in square patterns that name the wearer’s town', music: 'Panpipes played in pairs, each with half the notes', letters: 'Records kept in knotted cords, read aloud by trained keepers', sport: 'Relay running along the mountain roads', manners: 'Help given with a neighbor’s field is always returned in kind',
  },
  swahili: {
    building: 'Coral-stone townhouses with carved doors and a bench along the front', food: 'Coconut fish curry with {crop} and flatbread', drink: 'Ginger coffee, sold by the cup in the street', dress: 'Printed wraps with a proverb along the hem', music: 'Orchestras of zither, fiddle, and drum behind a single singer', letters: 'Long poems of advice, and proverbs for every quarrel', sport: 'Dhow racing, and a seed-counting board game', manners: 'Greetings take several minutes, and rushing them is rude',
  },
};

interface Idea { text: string; why?: string; climate?: Climate; niche?: Niche[]; body?: Archetype[]; not?: Archetype[] }
const WATER: Archetype[] = ['Molluscoid'], NO_VOICE: Archetype[] = ['Fungoid', 'Machine'];
const OWN: Record<HabitKey, Idea[]> = {
  building: [
    { text: 'Thick earthen walls with small high windows, joined into one roofline per street', climate: 'dry', why: 'The heat of their home climate' }, { text: 'Houses dug down around a shaded well', climate: 'dry', why: 'The heat of their home climate' },
    { text: 'Wind towers that pull cool air down into the rooms', climate: 'dry', why: 'The heat of their home climate' }, { text: 'Raised houses on posts, with deep eaves', climate: 'wet', why: 'Heavy rain in their home climate' },
    { text: 'Living hedges trained into walls and roofs', climate: 'wet', why: 'Fast growth in their home climate' }, { text: 'Brick terraces with roof gardens that catch the rain', climate: 'wet', why: 'Heavy rain in their home climate' },
    { text: 'Low domes heaped with earth, joined by tunnels', climate: 'cold', why: 'Long winters in their home climate' }, { text: 'Tall houses that share one great chimney', climate: 'cold', why: 'Long winters in their home climate' }, { text: 'Double walls packed with straw, and doors that never face the wind', climate: 'cold', why: 'Long winters in their home climate' },
    { text: 'Towers with perches and landing ledges instead of stairs', body: ['Avian'], why: 'They have wings' }, { text: 'Half-flooded ground floors, with dry rooms kept for guests', body: WATER, why: 'Skin that must stay damp' }, { text: 'Hexagonal cells added to the same wall for centuries', body: ['Insectoid'], why: 'Nest-building ancestors' },
    { text: 'Unadorned monolithic slabs cut to structural tolerances without surface ornament', body: ['Lithoid'], why: 'They are made of much the same thing' }, { text: 'Standard frames with every part numbered and replaceable', body: ['Machine'], why: 'Built as they are themselves' }, { text: 'Halls kept dark and damp, with one shaft of light', body: ['Fungoid'], why: 'Direct light dries them out' },
    { text: 'Circular layouts of collapsible dwellings retained even in permanent settlements', niche: ['grazer', 'hunter'], why: 'Ancestors who followed the herds' }, { text: 'Homes built mostly underground, with a false door', niche: ['burrower', 'ambusher'], why: 'Ancestors who lived in burrows' },
  ],
  food: [
    { text: 'Raw meat sliced at the table, with {crop} as a side dish at most', niche: ['hunter', 'ambusher'], why: 'Descended from predators' }, { text: 'Heavily aged and fermented protein dishes served in small portions', niche: ['scavenger'], why: 'Descended from scavengers' },
    { text: 'Grazing tables of leaves, shoots, and {crop}, eaten standing all day', niche: ['grazer'], why: 'Descended from grazers' }, { text: 'Broths thick with {crop}, sipped slowly for an hour', niche: ['filterer', 'rooted'], why: 'Descended from filter feeders' }, { text: 'A single vat of {crop} mash shared by a whole street', niche: ['swarm', 'caretaker'], why: 'Descended from colony dwellers' },
    { text: 'Flat {crop} bread used as plate and spoon', climate: 'dry', why: 'Little fuel for long cooking' }, { text: '{crop} baked in clay with sour fruit', climate: 'wet' }, { text: 'Stews of {crop} and smoked fat that stay on the fire all winter', climate: 'cold', why: 'Long winters' },
    { text: 'Seven small dishes in a fixed order, the last one always {crop}' }, { text: 'Dumplings of {crop} with a different filling for each day of the week' },
  ],
  drink: [
    { text: 'Hot spiced {crop} water', climate: 'cold' }, { text: 'Smoked tea, traded in bricks and once used as money' }, { text: 'Weak beer of {crop}, drunk from breakfast on' }, { text: 'Chilled tree sap harvested from family groves', climate: 'wet' },
    { text: 'Sour milk with salt', climate: 'dry' }, { text: 'Spirits of {crop}, served only when a contract is signed' }, { text: 'Mineral water, ranked by spring and by year', climate: 'dry' }, { text: 'Water or no beverage during meals, followed by sweet wine afterward' },
  ],
  dress: [
    { text: 'Layers of thin pale cloth, and a veil against the dust', climate: 'dry', why: 'Sun and dust' }, { text: 'Oiled capes and bare feet', climate: 'wet', why: 'Rain most days' }, { text: 'Quilted coats with sleeves that cover the hands', climate: 'cold', why: 'Cold most of the year' },
    { text: 'Dyed crests and leg rings, with little cloth', body: ['Avian'], why: 'Feathers do the work of clothes' }, { text: 'Shell paint, renewed at every molt', body: ['Insectoid'], why: 'They wear their armor already' }, { text: 'Metal and mineral inlays bonded to the carapace at major life stages', body: ['Lithoid'], why: 'Abrasive hide wears through woven fabrics rapidly' },
    { text: 'Enameled plates that show maker, model, and years of service', body: ['Machine'], why: 'They feel neither heat nor cold' }, { text: 'Wet silks that are sprayed through the day', body: ['Molluscoid', 'Fungoid'], why: 'Skin that must stay damp' }, { text: 'Heat-holding shawls, dropped at noon', body: ['Reptilian'], why: 'Cold blood' },
    { text: 'Plain gray for work, and family colors only at home' }, { text: 'One knotted cord for each year of study' }, { text: 'Masks in public, bare faces among friends' },
  ],
  music: [
    { text: 'Drumming on the walls and floor of the building itself' }, { text: 'Glass harps and long held notes' }, { text: 'Songs that take a year to finish, a verse each week' }, { text: 'Antiphonal choirs singing interlocking counter-rhythms', not: NO_VOICE }, { text: 'Whistled tunes that carry between hills', not: NO_VOICE, climate: 'cold' },
    { text: 'Rhythms tapped from hand to hand in the dark', body: ['Insectoid', 'Fungoid', 'Molluscoid'] }, { text: 'Chords too low for other peoples to hear', body: ['Lithoid'], why: 'They hear through the ground' }, { text: 'Algorithmic scores exchanged as raw data files rather than performed acoustically', body: ['Machine'] }, { text: 'Dawn choruses that whole towns join', body: ['Avian'], why: 'An instinct older than speech' },
  ],
  letters: [
    { text: 'Family chronicles, read aloud on the longest night', climate: 'cold' }, { text: 'Riddles, collected and answered over generations' }, { text: 'Voyage logs and frontier travelogues blending fact with fiction' }, { text: 'Domestic dramas centered on procedural and social disputes' }, { text: 'Legal case narratives published without verdicts for public debate' },
    { text: 'Poems carved where the subject happened' }, { text: 'Hunting epics, with real names and places', niche: ['hunter', 'ambusher'] }, { text: 'Long debates in verse between imaginary opponents' }, { text: 'Technical manuals and engineering treatises regarded as the highest literary form', body: ['Machine', 'Insectoid'] }, { text: 'Political satires staged in civic halls during annual reviews' },
  ],
  sport: [
    { text: 'Aerial races through the old quarters', body: ['Avian'] }, { text: 'Weight carrying, over days rather than minutes', body: ['Lithoid'] }, { text: 'Team chases across open country', niche: ['hunter', 'grazer'], why: 'Ancestors who ran for their lives' }, { text: 'Hide-and-search played by whole districts', niche: ['ambusher', 'burrower'], why: 'Ancestors who lay in wait' },
    { text: 'Tug-of-war between streets', niche: ['swarm', 'caretaker', 'rooted'] }, { text: 'Endurance swimming in cold water', climate: 'wet' }, { text: 'Sand sledding', climate: 'dry' }, { text: 'Long-distance skating', climate: 'cold' }, { text: 'A complex strategy board game played by correspondence across systems' }, { text: 'Zero-gravity handball in retired cargo holds' },
  ],
  manners: [
    { text: 'A deliberate pause before answering is expected as a sign of serious consideration' }, { text: 'Names are given only at the end of a first meeting' }, { text: 'Hosts eat first, to show that the food is safe', niche: ['scavenger', 'forager', 'hunter'] }, { text: 'Turning one’s back within arm’s reach is treated as a breach of protocol', niche: ['ambusher', 'hunter'], why: 'Descended from predators' },
    { text: 'Close physical proximity signals trust, while keeping distance signals hostility', niche: ['swarm', 'grazer', 'caretaker'], why: 'Herd and colony life' }, { text: 'Compliments are paid to a person’s parents, never to the person' }, { text: 'Debts are mentioned only in writing' }, { text: 'Guests leave a small token item behind to signify intent to return' }, { text: 'Interrupting is a sign of interest' },
  ],
};

export interface Setting { language: Language; species: Species | undefined; crop: Crop | undefined; climate: Climate | undefined }
/** What shapes the habits of a people: the climate, crop, and bodies of those who speak the language. */
export function settingOf(g: Pick<GalaxyData, 'species' | 'crops' | 'systems'>, language: Language, at?: Planet, empire?: Empire): Setting {
  const species = g.species.find((s) => s.id === (empire?.speciesId ?? language.speciesId));
  const origin = g.species.find((s) => s.id === language.speciesId);
  const home = g.systems.find((s) => s.id === language.homeId)?.planets.find((p) => p.speech?.id === language.id || p.isHomeworld);
  const crop = g.crops?.find((c) => c.id === (at ?? home)?.ecology?.crop) ?? g.crops?.find((c) => c.speciesId === language.speciesId);
  return { language, species, crop, climate: CLIMATES[(origin?.climate ?? home?.biome) as Planet['biome']] };
}

/** The habits of a people, ready to print. */
export function habitsOf({ language, species, crop, climate }: Setting): Habit[] {
  const old = `${language.root}:${language.tongue.culture ?? ''}`;
  const earth = language.tongue.culture && EARTH[language.tongue.culture];
  const body = species?.archetype, plant = crop?.name.toLowerCase().split(' ').at(-1) ?? 'grain';
  return KEYS.map((key): Habit => {
    // A people that has gone its own way keeps some habits of its ancestors and drops others
    const own = language.parent && hashString(`${language.id}:${key}`) % 10 < 4;
    const rng = new PRNG(`${own ? language.id : old}:${key}`);
    const label = LABELS[key];
    if (body === 'Machine' && (key === 'food' || key === 'drink')) {
      return { key, label, why: 'They have no need to eat', text: key === 'food' ? 'No meals. Units schedule shared power-bus charging blocks during off-shift hours' : 'Specialized lubricants and coolants exchanged during maintenance visits' };
    }
    const say = (text: string) => upper(text.replace(/\{crop\}/g, plant));
    if (earth) {
      const made = say(rng.pick(earth[key].split('|')));
      const local = key === 'building' && climate ? { dry: 'Built of brick and earth, with few windows on the street', wet: 'Raised a step above the street, against floods', cold: 'Thick-walled, with one room that is always kept warm' }[climate] : undefined;
      return { key, label, text: local ? `${made}. ${local}` : made };
    }
    const fits = OWN[key].filter((i) => (!i.climate || i.climate === climate) && (!i.niche || (species?.niche && i.niche.includes(species.niche))) && (!i.body || (body && i.body.includes(body))) && !(body && i.not?.includes(body)));
    // What follows from their bodies and their past says more about them than taste does
    const idea = rng.pickWeighted(fits.map((value) => ({ value, weight: value.body ? 4 : value.niche ? 3 : value.climate ? 2 : 1 })));
    return { key, label, text: say(idea.text), why: idea.why };
  });
}

// ---------------------------------------------------------------- the year

export interface Festival { name: string; when?: string; what: string }
/** The days a nation stops work, and what for. */
export function festivalsOf(g: GalaxyData, e: Empire): Festival[] {
  const capital = g.systems.find((s) => s.id === e.capitalSystemId);
  const seat = capital?.planets.filter((p) => p.colonyEmpireId === e.id).sort((a, b) => b.populationBillions - a.populationBillions)[0];
  const calendar: Calendar | undefined = seat && calendarOf(seat, capital!.spectralClass);
  const rng = new PRNG(`${e.id}:${e.foundedYear}:festivals`);
  const on = (at: number) => (calendar && dateAt(calendar, at)) || undefined;
  const l = g.languages?.find((x) => x.id === e.speech?.id), own = shortNationName(e.name);
  const out: Festival[] = [{ name: 'Founding Day', when: on(rng.next()), what: `Marks the founding of ${own} in Year ${e.foundedYear}` }];
  const crop = l && settingOf(g, l, seat, e).crop;
  if (crop && g.species.find((s) => s.id === e.speciesId)?.archetype !== 'Machine') {
    const word = l && wordFor(l.tongue, 'harvest');
    out.push({ name: word ? `${upper(word)}, the harvest feast` : 'Harvest Feast', when: on(rng.range(0.6, 0.8)), what: `The first of the new ${crop.name.toLowerCase().split(' ').at(-1)} is shared with neighbors before any is sold` });
  }
  const faith = g.faiths?.find((f) => f.id === e.stateFaithId);
  const holy = faith?.doctrine?.holyDays[0];
  if (holy) out.push({ name: holy.name, when: on(holy.at), what: `${upper(holy.what)}. Kept by ${faith!.name}` });
  const free = e.laws?.log.filter((x) => x.key === 'labor' && x.to === 2).at(-1);
  if (free) out.push({ name: 'Freedom Day', when: on(rng.next()), what: `Marks the end of forced labor in Year ${free.year}` });
  const quarter = (g.communities ?? []).filter((c) => c.until === undefined && c.people >= 0.05 && g.systems.find((s) => s.id === c.systemId)?.planets.some((p) => p.id === c.planetId && p.colonyEmpireId === e.id)).sort((a, b) => b.people - a.people)[0];
  const old = quarter && g.empires.find((x) => x.id === quarter.from);
  if (quarter && old) out.push({ name: `${quarter.name} Days`, when: on(rng.next()), what: quarter.exiled !== undefined ? `Kept by the exiles of ${shortNationName(old.name)}, who carry its flag through the streets once a year` : `Food stalls and music from ${shortNationName(old.name)}. It began in one street and is now kept by people who have never been there` });
  const ship = (g.warships ?? []).filter((w) => w.builtBy === e.id && w.role === 'flagship' && w.ended?.how === 'destroyed').sort((a, b) => b.ended!.year - a.ended!.year)[0];
  if (ship) out.push({ name: `Day of the ${ship.name}`, when: on(rng.next()), what: `Every dock falls silent for the crew of the ${ship.name}, lost in Year ${ship.ended!.year}` });
  const won = g.events.filter((x) => x.empireId === e.id && x.battle && x.battle.systemsTaken > 0).sort((a, b) => b.battle!.systemsTaken - a.battle!.systemsTaken || b.year - a.year)[0];
  if (won) out.push({ name: `${won.battle!.place} Day`, when: on(rng.next()), what: `Parades in memory of the victory there in Year ${won.year}` });
  // A nation that seldom wins abroad remembers the time it was not beaten at home
  const stood = won ? undefined : g.events.filter((x) => x.empireId === e.id && x.battle?.result === 'repulse').flatMap((x) => (x.battle!.ground ?? []).filter((f) => f.result === 'held' && f.days >= 40).map((f) => ({ f, year: x.year }))).sort((a, b) => b.f.days - a.f.days)[0];
  if (stood) out.push({ name: `${stood.f.planet} Day`, when: on(rng.next()), what: `A minute of silence for those who held ${stood.f.planet} in Year ${stood.year}` });
  return out;
}

/** The neighbor a nation buys from and meets with most, whose habits its young copy. */
export function fashionOf(g: GalaxyData, e: Empire): { from: Empire; what: Habit } | null {
  const weight = new Map<string, number>();
  const add = (id: string | undefined, n: number) => id && id !== e.id && weight.set(id, (weight.get(id) ?? 0) + n);
  for (const supply of Object.values(e.goods ?? {})) add(supply?.from, 1);
  // Books and songs travel where freight does not
  for (const x of g.empires) if ((x.esteem ?? 0) >= 2 && e.allies.includes(x.id)) add(x.id, 0.5);
  // People who moved here cook for their neighbors, and companies sell what they know
  const held = new Set(g.systems.filter((s) => s.empireId === e.id).map((s) => s.id));
  for (const c of g.communities ?? []) if (c.until === undefined && held.has(c.systemId)) add(c.from, Math.min(1.5, 0.3 + c.people));
  for (const c of g.companies ?? []) if (c.until === undefined && c.offices.some((id) => held.has(id))) add(c.first.empireId, 0.3);
  for (const f of g.federations) if (f.memberEmpireIds.includes(e.id)) for (const id of f.memberEmpireIds) add(id, 0.6);
  const renown = (x: Empire) => (weight.get(x.id) ?? 0) * (0.5 + (x.population?.prosperity ?? 0.5)) * (x.age?.kind === 'Golden' ? 1.6 : 1) * (1 + (x.esteem ?? 0) * 0.2);
  const partner = g.empires.filter((x) => weight.has(x.id) && x.status === 'Active' && x.speech && x.authority !== 'Gestalt' && x.speech.id !== e.speech?.id).sort((x, y) => renown(y) - renown(x) || x.id.localeCompare(y.id))[0];
  const l = partner && g.languages?.find((x) => x.id === partner.speech!.id), mine = g.languages?.find((x) => x.id === e.speech?.id);
  if (!l || !mine) return null;
  const theirs = habitsOf(settingOf(g, l, undefined, partner)), ours = habitsOf(settingOf(g, mine, undefined, e));
  const kinds: HabitKey[] = ['music', 'food', 'dress', 'sport', 'drink'];
  const what = new PRNG(`${e.id}:${partner.id}:fashion`).pick(theirs.filter((h) => kinds.includes(h.key)));
  return ours.some((h) => h.text === what.text) ? null : { from: partner, what };
}

/** Books, plays, and monuments by the people of a nation, newest first. */
export const worksOf = (g: Pick<GalaxyData, 'figures'>, empireId?: string) =>
  (g.figures ?? []).filter((f) => !empireId || f.empireId === empireId).flatMap((by) => (by.works ?? []).map((work) => ({ by, work }))).sort((a, b) => b.work.year - a.work.year);
