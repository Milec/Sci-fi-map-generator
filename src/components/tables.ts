import { COMPANY_KINDS } from '../sim/companies';
import { WHY_CAME } from '../sim/migrants';
import { disputeText, hostageText, inForce, PACTS, pactText, PLOTS } from '../sim/diplomacy';
import { upper } from '../sim/util';
import { cultureOf } from '../sim/cultures';
import { cityNote, peopleNote, personNote, starNote, type NameNote } from '../sim/etymology';
import { armyRank, armyWorld, whereIs } from '../sim/armies';
import { skillName, TROOPS } from '../sim/troops';
import { campaignsOf } from '../sim/campaigns';
import { buildWars } from '../sim/chronicle';
import { habitsOf, HABIT_LABELS, settingOf, worksOf } from '../sim/daily';
import { citiesOf, inRuins } from '../sim/cities';
import { crimeWord, freedomOf, LAW_KEYS, LAWS } from '../sim/law';
import { ROLES } from '../sim/figures';
import { holyWorlds, ISSUES, SHAPES } from '../sim/religion';
import { motionOf, skyOf } from '../sim/astronomy';
import { GOOD_IDS, GOODS } from '../sim/goods';
import { tierNames } from '../sim/focus';
import { specialtyName } from '../sim/specialties';
import { FEATURES, LIFE_STATE, MYSTERIES, PHENOMENA } from '../sim/features';
import { describeTechnology, TECH_FIELDS, TECH_IDS, TECHNOLOGIES } from '../sim/technology';
import { administrationOf, holderText, SUCCESSIONS, type Division } from '../sim/administration';
import { partitionEmpires } from '../sim/chronicle';
import { biomeLabel } from '../sim/narrative';
import { shipRank, WARSHIPS, winsOf, wreckPlace } from '../sim/navy';
import { getSystemEmpires } from '../sim/ownership';
import { LANE_TIERS, tierOf } from '../sim/roads';
import { DEFAULT_TRAVEL } from '../sim/routing';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import { gridRef } from '../render/regions';
import { SPECTRAL_META } from '../sim/systems';
import { MARKER_ICONS } from '../render/markers';
import type { Empire, GalaxyData, Planet, SelectionTarget, SpectralClass } from '../types/galaxy';

type Cell = string | number;

export interface Row {
  key: string;
  cells: Cell[];
  /** Where the map goes when the row is clicked */
  target: SelectionTarget;
}

export interface Table {
  id: string;
  label: string;
  columns: string[];
  rows: Row[];
}

const named = (n: NameNote | undefined) => [n?.language ?? '', n?.meaning ?? ''];
const round = (n: number, d = 1) => Number(n.toFixed(d));

const skyCells = (p: Planet, star: SpectralClass) => {
  const m = motionOf(p, star);
  return [m.dayHours === null ? 'Tidally locked' : round(m.dayHours, 1), round(m.yearDays, 1), m.tilt, skyOf(p, m).tide, round(p.climate?.warming ?? 0, 1)];
};

export function buildTable(g: GalaxyData, id: string): Table {
  const nation = new Map(g.empires.map((e) => [e.id, e]));
  const species = new Map(g.species.map((s) => [s.id, s]));
  const faith = new Map((g.faiths ?? []).map((f) => [f.id, f.name]));
  const region = new Map([...g.sectors, ...g.quadrants].map((r) => [r.id, r.name]));
  const owner = (e: string | null) => (e ? nation.get(e)?.name ?? '' : '');
  const people = (s: GalaxyData['systems'][number]) => s.planets.reduce((n, p) => n + p.populationBillions, 0);

  switch (id) {
    case 'nations': {
      const fallen = new Set(partitionEmpires(g).fallen.map((e) => e.id));
      const land = new Map<string, number>();
      for (const s of g.systems) for (const e of getSystemEmpires(s)) land.set(e, (land.get(e) ?? 0) + 1);
      const capital = new Map(g.systems.map((s) => [s.id, s.name]));
      return {
        id, label: 'Nations',
        columns: ['Name', 'Status', 'Government', 'Species', 'Ruler', 'Ruling Faction', 'Capital', 'Systems', 'Population (B)', 'Tech', 'Fleet Power', 'Stability', 'Founded', 'GDP (T credits)', 'Tax %', 'Debt %', 'Inflation %', 'Inequality %', 'Local Autonomy %', 'Freedom', 'Labor', 'Rank', 'Citizenship', 'Schooling', 'Courts', 'Crime', 'Regional Goods'],
        rows: g.empires.filter((e) => !g.focus || g.focus.nations.includes(e.id)).map((e) => ({
          key: e.id,
          target: { type: 'empire', id: e.id },
          cells: [
            e.name, fallen.has(e.id) ? 'Fallen' : e.crisisId ? 'Crisis' : e.overlordId ? 'Vassal' : 'Independent',
            e.governmentSubType ?? e.government, species.get(e.speciesId)?.name ?? '',
            e.rulers?.find((r) => r.endedYear === null)?.name ?? '', e.factions?.find((f) => f.ruling)?.name ?? '', capital.get(e.capitalSystemId) ?? '',
            land.get(e.id) ?? 0, round(e.population?.total ?? 0), e.techLevel, Math.round(e.fleetPower),
            fallen.has(e.id) ? 0 : Math.round(e.economy?.stability ?? 0), e.foundedYear,
            ...(e.finance && !fallen.has(e.id)
              ? [Math.round(e.finance.gdp), round(e.finance.tax * 100), Math.round(e.finance.debt * 100), round(e.finance.inflation * 100), Math.round(e.finance.inequality * 100), Math.round(e.finance.selfRule * 100)]
              : ['', '', '', '', '', '']),
            ...(e.laws && !fallen.has(e.id) ? [freedomOf(e.laws), ...LAW_KEYS.map((k) => LAWS[k].of[e.laws!.level[k]].name), crimeWord(e.laws.crime)] : ['', '', '', '', '', '', '']),
            fallen.has(e.id) ? '' : GOOD_IDS.filter((x) => e.goods?.[x]?.own).map((x) => GOODS[x].name).join(', '),
          ],
        })),
      };
    }
    case 'divisions': {
      const place = new Map(g.systems.map((s) => [s.id, s.name]));
      const list = (e: Empire, ds: Division[], within: string): Row[] =>
        ds.flatMap((d) => [
          {
            key: d.id,
            target: { type: 'system', id: d.seatId } as SelectionTarget,
            cells: [d.name, d.tier.unit, holderText(d.holder), d.holder.trait ?? '', e.officials?.[d.id.slice(e.id.length + 1)]?.loyalty ?? '', SUCCESSIONS[d.tier.succession].how, ...named(personNote(g, d.holder.name, d.holder.nameIn, d.holder.familyIn)), e.name, within, place.get(d.seatId) ?? '', d.systemIds.length, d.worlds, round(d.people)],
          },
          ...list(e, d.children, d.name),
        ]);
      return {
        id, label: 'Divisions',
        columns: ['Name', 'Kind', 'Holder', 'Trait', 'Loyalty', 'Succession', 'Name Language', 'Name Meaning', 'Nation', 'Parent', 'Seat', 'Systems', 'Colonies', 'Population (B)'],
        rows: g.empires.flatMap((e) => list(e, administrationOf(g, e.id)?.divisions ?? [], '')).filter((r) => !g.focus || place.has(r.target!.id)),
      };
    }
    case 'worlds':
      return {
        id, label: 'Worlds',
        columns: ['Name', 'System', 'Type', 'Size', 'Habitability %', 'Temperature (K)', 'Gravity (g)', 'Day (hours)', 'Year (days)', 'Axial Tilt', 'Tides (m)', 'Warming (K)', 'Ecology (0–100)', 'Staple Crop', 'Native Disease', 'Owner', 'Population (B)', 'Specialty', 'Faith', 'Language', 'Known As', 'Features', 'Active Event', 'Local Powers', 'Wildlife', 'Mystery', 'Anomaly', 'Deposit', 'Food Price'],
        rows: g.systems.flatMap((s) =>
          s.planets.map((p) => ({
            key: p.id,
            target: { type: 'system' as const, id: s.id },
            cells: [
              p.name, s.name, biomeLabel(p.biome), p.size, p.habitability, p.temperatureK, p.gravityG, ...skyCells(p, s.spectralClass), p.ecology?.life ? p.ecology.health : '', g.crops?.find((c) => c.id === p.ecology?.crop)?.name ?? '', p.ecology?.fever?.name.replace(/^the /, '') ?? '', owner(p.colonyEmpireId),
              round(p.populationBillions, 2), p.specialty ? specialtyName(p.specialty.kind, p.biome) : '', (p.faithId && faith.get(p.faithId)) || '', g.languages?.find((l) => l.id === p.speech?.id)?.name ?? '', p.character?.renown?.title ?? '',
              p.character?.features.map((x) => FEATURES[x].name).join(', ') ?? '', p.character?.phenomenon ? PHENOMENA[p.character.phenomenon.kind].name : '',
              p.character?.powers?.map((w) => w.name).join(', ') ?? '', p.character?.life ? `${p.character.life.name} (${LIFE_STATE[p.character.life.state].toLowerCase()})` : '',
              p.character?.mystery ? `${MYSTERIES[p.character.mystery.kind].name} (${p.character.mystery.answer ? 'solved' : 'unsolved'})` : '', p.anomaly ?? '',
              p.deposit ? GOODS[p.deposit].name : '', p.economy.prices?.food ?? '',
            ],
          }))
        ),
      };
    case 'wars':
      return {
        id, label: 'Wars',
        columns: ['Name', 'Goal', 'Attacker', 'Defender', 'Started', 'Ended', 'Battles', 'Campaigns', 'Dead (B)', 'Outcome', 'Terms', 'Truce Until'],
        rows: buildWars(g).map((w) => {
          const at = w.events.find((e) => e.systemId && g.systems.some((s) => s.id === e.systemId))?.systemId, r = g.wars?.find((x) => x.id === w.id);
          const side = (ids: string[]) => ids.map(owner).join(', ');
          return {
            key: w.id, target: at ? { type: 'system' as const, id: at } : null,
            cells: [
              w.name, w.goal ?? '', side([w.aggressorId, ...w.aggressorAllyIds]), side([w.defenderId, ...w.defenderAllyIds]), w.startYear, w.ongoing ? '' : w.endYear, w.battles,
              campaignsOf(w.events, new Map(), new Map()).length, round(w.deathsBillions ?? 0), w.outcome, r?.treaty?.map((c) => c.text).join('; ') ?? '', w.truceUntil ?? '',
            ],
          };
        }),
      };
    case 'armies':
      return {
        id, label: 'Armies',
        columns: ['Name', 'Nation', 'Kind', 'Soldiers (M)', 'Full Strength (M)', 'Training', 'Status', 'Where', 'Raised', 'Raised On', 'Commander', 'Victories', 'Defeats', 'Last Action'],
        rows: [...(g.armies ?? [])].sort(armyRank).map((a) => ({
          key: a.id, target: { type: 'army' as const, id: a.id },
          cells: [
            a.name, owner(a.empireId), TROOPS[a.kind].label, round(a.troops * 1000, 0), round(a.full * 1000, 0), skillName(a.skill), a.status, whereIs(g, a), a.raised, armyWorld(g, a.homeId)?.name ?? '',
            g.figures?.find((f) => f.id === a.leaderId)?.name ?? '', a.honors.filter((h) => h.won).length, a.honors.filter((h) => !h.won).length, a.honors.at(-1)?.text ?? '',
          ],
        })),
      };
    case 'ships':
      return {
        id, label: 'Ships',
        columns: ['Name', 'Meaning', 'Named For', 'Kind', 'Nation', 'Built By', 'Launched', 'Yard', 'Victories', 'State', 'Ended', 'How It Ended', 'Wreck'],
        rows: [...(g.warships ?? [])].sort(shipRank).map((w) => {
          const at = w.wreck?.systemId ?? g.fleets.find((f) => f.id === w.fleetId)?.systemId;
          return {
            key: w.id, target: at ? { type: 'system' as const, id: at } : null,
            cells: [
              w.name, w.meaning ?? '', w.after ?? '', WARSHIPS[w.role].label, owner(w.empireId), owner(w.builtBy), w.built, w.yard, winsOf(w), w.ended ? w.ended.how : 'in service', w.ended?.year ?? '', w.ended?.text ?? '', w.wreck ? wreckPlace(g, w) : '',
            ],
          };
        }),
      };
    case 'treaties':
      return {
        id, label: 'Treaties',
        columns: ['Kind', 'Nation', 'Other Nation', 'Since', 'Until', 'State', 'Details'],
        rows: (g.dealings ?? []).flatMap((d) => {
          const [a, b] = d.sides, target = { type: 'empire' as const, id: a };
          return [
            ...d.pacts.map((p) => ({ key: `${d.id}${p.kind}${p.since}`, target, cells: [PACTS[p.kind].label, owner(a), owner(b), p.since, p.until ?? '', inForce(p) ? 'in force' : 'ended', pactText(g, p)] })),
            ...d.disputes.map((x) => ({ key: `${d.id}${x.systemId}${x.since}`, target: { type: 'system' as const, id: x.systemId }, cells: [`Dispute over ${g.systems.find((s) => s.id === x.systemId)?.name ?? 'a star'}`, owner(x.holder), owner(x.claimant), x.since, x.until ?? '', x.how ?? 'open', [disputeText(g, x).what, disputeText(g, x).end].filter(Boolean).join(' ')] })),
            ...d.hostages.map((h) => ({ key: `${d.id}${h.name}${h.since}`, target, cells: [`Hostage: ${h.name}`, owner(h.from), owner(h.at), h.since, h.until ?? '', h.how ?? 'held', hostageText(g, h)] })),
          ];
        }),
      };
    case 'plots':
      return {
        id, label: 'Secret Operations',
        columns: ['Kind', 'By', 'Against', 'Year', 'Succeeded', 'Made Public', 'Agent', 'What Happened'],
        rows: (g.plots ?? []).map((p) => ({
          key: p.id, target: { type: 'system' as const, id: p.systemId },
          cells: [PLOTS[p.kind], owner(p.by), owner(p.against), p.year, p.worked ? 'yes' : 'no', p.exposed ?? '', g.figures?.find((f) => f.id === p.agentId)?.name ?? '', upper(p.text)],
        })),
      };
    case 'companies':
      return {
        id, label: 'Companies',
        columns: ['Name', 'Kind', 'Founded', 'Closed', 'Chartered By', 'Head Office', 'Under', 'Offices', 'Worth (T credits)', 'Latest'],
        rows: (g.companies ?? []).map((c) => ({
          key: c.id, target: { type: 'system' as const, id: c.seatId },
          cells: [c.name, COMPANY_KINDS[c.kind].label, c.founded, c.until ?? '', owner(c.first.empireId), g.systems.find((s) => s.id === c.seatId)?.name ?? '', c.until === undefined ? owner(c.hostId) : '', c.until === undefined ? c.offices.length : 0, c.until === undefined ? c.worth : 0, c.log.at(-1)?.text ?? ''],
        })),
      };
    case 'communities':
      return {
        id, label: 'Migrants',
        columns: ['Community', 'World', 'Lives In', 'Came From', 'Since', 'Until', 'People (B)', 'Why', 'Latest'],
        rows: (g.communities ?? []).map((c) => {
          const w = g.systems.find((s) => s.id === c.systemId)?.planets.find((p) => p.id === c.planetId);
          return { key: c.id, target: { type: 'system' as const, id: c.systemId }, cells: [c.name, w?.name ?? '', owner(w?.colonyEmpireId ?? null), owner(c.from), c.since, c.until ?? '', c.until === undefined ? c.people : 0, upper(WHY_CAME[c.why]), c.log.at(-1)?.text ?? ''] };
        }),
      };
    case 'pirates':
      return {
        id, label: 'Pirates',
        columns: ['Name', 'Haven', 'Captain', 'Since', 'Until', 'Ships', 'Great Raids', 'End'],
        rows: (g.bands ?? []).map((b) => {
          const w = g.wilds?.find((x) => x.id === b.regionId);
          return { key: b.id, target: { type: 'system' as const, id: w?.lairSystemId ?? '' }, cells: [b.name, w?.name ?? '', g.figures?.find((f) => f.id === b.captainId)?.name ?? '', b.since, b.until ?? '', b.until === undefined ? b.ships : 0, b.prizes, b.how ?? ''] };
        }),
      };
    case 'works':
      return {
        id, label: 'Works of Art',
        columns: ['Name', 'Kind', 'Year', 'By', 'Nation', 'About'],
        rows: worksOf(g).map(({ by, work: w }) => {
          const about = w.about ? g.events.find((e) => e.id === w.about) : undefined;
          return { key: w.title, target: g.empires.some((e) => e.id === by.empireId) ? { type: 'empire' as const, id: by.empireId } : null, cells: [w.title, w.kind, w.year, by.name, owner(by.empireId), about ? `${about.title}, Year ${about.year}` : ''] };
        }),
      };
    case 'cities':
      return {
        id, label: 'Cities',
        columns: ['Name', 'Name Language', 'Name Meaning', 'World', 'System', 'Nation', 'Population (M)', 'Founded', 'Founded By', 'Times Sacked', 'State', 'Former Names'],
        rows: citiesOf(g.systems).map(({ city: c, planet: p, system: s, people: n }, i) => ({
          key: `${p.id}:${i}`,
          target: { type: 'system' as const, id: s.id },
          cells: [
            c.name, ...named(cityNote(g, c)), p.name, s.name, owner(p.colonyEmpireId), Math.round(n * 1000), c.since, owner(c.by), c.marks?.filter((m) => m.kind === 'sacked').length ?? 0,
            c.until !== undefined ? 'Abandoned' : inRuins(c) ? 'Partly in ruins' : 'Standing', c.was?.map((w) => w.name).join(', ') ?? '',
          ],
        })),
      };
    case 'species': {
      const total = new Map<string, number>();
      const worlds = new Map<string, number>();
      for (const p of g.systems.flatMap((s) => s.planets)) {
        for (const [sp, share] of Object.entries(p.demographics ?? {})) {
          total.set(sp, (total.get(sp) ?? 0) + share * p.populationBillions);
          worlds.set(sp, (worlds.get(sp) ?? 0) + 1);
        }
      }
      return {
        id, label: 'Species',
        columns: ['Name', 'Name Meaning', 'Kind', 'Traits', 'Population (B)', 'Worlds', 'Parent Species'],
        rows: g.species.filter((s) => !g.focus || total.get(s.id)).map((s) => ({
          key: s.id,
          target: g.systems.some((x) => x.id === s.homeSystemId) ? { type: 'system', id: s.homeSystemId } : null,
          cells: [
            s.name, peopleNote(g, s)?.meaning ?? '', s.archetype, s.traits.join(', '), round(total.get(s.id) ?? 0), worlds.get(s.id) ?? 0,
            (s.parentSpeciesId && species.get(s.parentSpeciesId)?.name) || '',
          ],
        })),
      };
    }
    case 'languages': {
      const all = g.languages ?? [];
      const spoken = new Map<string, [people: number, worlds: number]>();
      for (const p of g.systems.flatMap((s) => s.planets)) {
        if (!p.speech) continue;
        const [n, w] = spoken.get(p.speech.id) ?? [0, 0];
        spoken.set(p.speech.id, [n + p.populationBillions, w + 1]);
      }
      return {
        id, label: 'Languages',
        columns: ['Name', 'Culture', 'Family', 'Parent', 'Since', 'Extinct', 'First Speakers (B)', 'Worlds', 'Peak Speakers (B)', 'Official In', 'Trade Language', 'Known For', ...HABIT_LABELS],
        rows: all.filter((l) => !g.focus || spoken.has(l.id)).map((l) => ({
          key: l.id,
          target: g.systems.some((s) => s.id === l.homeId) ? { type: 'system', id: l.homeId } : null,
          cells: [
            l.name, cultureOf(l.tongue.culture)?.label ?? '', all.find((x) => x.id === l.root)?.name ?? l.name, all.find((x) => x.id === l.parent)?.name ?? '', l.since, l.until ?? '', round(spoken.get(l.id)?.[0] ?? 0), spoken.get(l.id)?.[1] ?? 0, l.peak,
            g.empires.filter((e) => e.speech?.id === l.id && g.systems.some((s) => s.empireId === e.id)).map((e) => e.name).join(', '), l.trade ? `${l.trade.since}–${l.trade.until ?? 'now'}` : '', l.change ?? '',
            ...habitsOf(settingOf(g, l)).map((h) => h.text),
          ],
        })),
      };
    }
    case 'faiths': {
      const held = new Map<string, [people: number, worlds: number]>();
      for (const p of g.systems.flatMap((s) => s.planets)) {
        if (!p.faithId || p.populationBillions <= 0) continue;
        const [n, w] = held.get(p.faithId) ?? [0, 0];
        held.set(p.faithId, [n + p.populationBillions, w + 1]);
      }
      return {
        id, label: 'Faiths',
        columns: ['Name', 'Kind', 'Founded', 'Founder', 'Parent Faith', 'Schism Cause', 'Followers (B)', 'Worlds', 'Holy Worlds', 'State Faith In', 'Clergy', 'Afterlife'],
        rows: (g.faiths ?? []).filter((f) => !g.focus || held.has(f.id)).map((f) => ({
          key: f.id,
          target: g.systems.some((s) => s.id === f.originSystemId) ? { type: 'system', id: f.originSystemId } : null,
          cells: [
            f.name, f.doctrine ? SHAPES[f.doctrine.shape].label : f.kind, f.foundedYear, g.figures?.find((x) => x.id === f.founderId)?.name ?? '', (f.parentFaithId && faith.get(f.parentFaithId)) || '', f.splitOver ? ISSUES[f.splitOver].label : '',
            round(held.get(f.id)?.[0] ?? 0), held.get(f.id)?.[1] ?? 0, holyWorlds(g.systems, f.id).length,
            g.empires.filter((e) => e.stateFaithId === f.id && g.systems.some((s) => s.empireId === e.id)).map((e) => e.name).join(', '), f.doctrine?.clergy.title ?? '', f.doctrine?.after ?? '',
          ],
        })),
      };
    }
    case 'people':
      return {
        id, label: 'Notable People',
        columns: ['Name', 'Name Language', 'Name Meaning', 'Role', 'Nation', 'Species', 'Born', 'Died', 'Trait', 'Battles Won', 'Battles Lost', 'Fame', 'Known For', 'Fate'],
        rows: (g.figures ?? []).filter((f) => !g.focus || g.systems.some((s) => s.id === f.systemId)).map((f) => ({
          key: f.id,
          target: g.systems.some((s) => s.id === f.systemId) ? { type: 'system', id: f.systemId } : null,
          cells: [
            f.name, ...named(personNote(g, f.name, f.nameIn ?? f.speciesId)), ROLES[f.role].label, owner(f.empireId), species.get(f.speciesId)?.name ?? '', f.born, f.died ?? '', f.trait,
            f.record?.[0] ?? '', f.record?.[1] ?? '', f.fame, f.works?.[0]?.title ?? f.deeds[0]?.text ?? '', f.fate ?? '',
          ],
        })),
      };
    case 'houses':
      return {
        id, label: 'Houses',
        columns: ['Name', 'Nation', 'Kind', 'Status', 'Founded', 'Ended', 'Rulers', 'Living', 'Open Feuds', 'Missing'],
        rows: (g.houses ?? []).map((h) => {
          const seat = nation.get(h.empireId)?.capitalSystemId;
          return {
            key: h.id,
            target: seat && g.systems.some((s) => s.id === seat) ? { type: 'system', id: seat } : null,
            cells: [
              h.name, owner(h.empireId), { royal: 'Royal', ruling: 'Ruling family', political: 'Political family' }[h.kind], h.status, h.foundedYear, h.endedYear ?? '',
              h.people.filter((p) => p.rulerId).length, h.people.filter((p) => !p.origin && !p.moved && p.died === null && (p.lost === undefined || p.returned !== undefined)).length,
              h.feuds.filter((f) => f.endedYear === undefined).length, h.people.filter((p) => p.lost !== undefined && p.returned === undefined).length,
            ],
          };
        }),
      };
    case 'routes': {
      const at = new Map(g.systems.map((s) => [s.id, s]));
      const ly = (g.travel ?? DEFAULT_TRAVEL).radiusLy / g.radius;
      return {
        id, label: 'Routes',
        columns: ['Name', 'From', 'To', 'Stops', 'Length (ly)', 'Nations Crossed', 'Founded', 'Ended'],
        rows: (g.majorRoutes ?? []).map((r) => {
          const stops = r.systemIds.map((x) => at.get(x)).filter((s) => s !== undefined);
          const length = stops.reduce((n, s, i) => (i ? n + Math.hypot(s.x - stops[i - 1].x, s.y - stops[i - 1].y, s.z - stops[i - 1].z) : 0), 0);
          const mid = stops[Math.floor(stops.length / 2)];
          return {
            key: r.id,
            target: mid ? { type: 'system' as const, id: mid.id } : null,
            cells: [
              r.name, stops[0]?.name ?? '', stops[stops.length - 1]?.name ?? '', stops.length, Math.round(length * ly),
              new Set(stops.map((s) => s.empireId).filter(Boolean)).size, r.foundedYear, r.endedYear ?? '',
            ],
          };
        }),
      };
    }
    case 'technologies': {
      const alive = new Set(partitionEmpires(g).living.map((e) => e.id));
      const nations = g.empires.filter((e) => !e.crisisId);
      return {
        id, label: 'Technologies',
        columns: ['Name', 'Field', 'Level', 'Effect', 'Requires', 'Excludes', 'Nations', 'First Discovered By', 'Since'],
        rows: TECH_IDS.map((x) => {
          const def = TECHNOLOGIES[x];
          const knowers = nations.flatMap((e) => (e.technologies ?? []).filter((t) => t.id === x).map((t) => ({ e, year: t.year }))).sort((a, b) => a.year - b.year);
          return {
            key: x,
            target: knowers[0] ? { type: 'empire' as const, id: knowers[0].e.id } : null,
            cells: [
              def.name, TECH_FIELDS[def.field], def.minLevel, describeTechnology(x), def.requires ? TECHNOLOGIES[def.requires].name : '',
              def.rulesOut ? TECHNOLOGIES[def.rulesOut].name : '', knowers.filter(({ e }) => alive.has(e.id)).length, knowers[0]?.e.name ?? '', knowers[0]?.year ?? '',
            ],
          };
        }),
      };
    }
    case 'wilds': {
      const at = new Map(g.systems.map((s) => [s.id, s]));
      const held = new Map<string, number>();
      for (const w of wildSystems(g).values()) held.set(w.id, (held.get(w.id) ?? 0) + 1);
      return {
        id, label: 'Wild Space',
        columns: ['Name', 'Kind', 'Home to', 'Center', 'Active Systems', 'Tech Required', 'Since', 'Tamed', 'Lost Expeditions'],
        rows: (g.wilds ?? []).map((w) => ({
          key: w.id,
          target: at.has(w.lairSystemId) ? { type: 'system' as const, id: w.lairSystemId } : null,
          cells: [
            w.name, WILD_KINDS[w.kind].label, w.dweller, at.get(w.lairSystemId)?.name ?? '', held.get(w.id) ?? 0, Math.round(w.difficulty),
            w.sinceYear > 0 ? w.sinceYear : 'Pre-FTL', w.endYear ?? '', w.lostExpeditions,
          ],
        })),
      };
    }
    case 'markers': {
      const star = new Map(g.systems.map((s) => [s.id, s.name]));
      return {
        id, label: 'Markers',
        columns: ['Name', 'Kind', 'Star', 'Notes', 'Secret'],
        rows: (g.markers ?? []).map((m) => ({
          key: m.id,
          target: { type: 'marker', id: m.id },
          cells: [m.name, MARKER_ICONS[m.icon].label, (m.systemId && star.get(m.systemId)) || '', m.notes, m.secret ? 'Yes' : ''],
        })),
      };
    }
    default: {
      const lanes = new Map<string, number>();
      const best = new Map<string, number>();
      const ships = new Map<string, number>();
      for (const l of g.hyperlanes) {
        for (const end of [l.from, l.to]) {
          lanes.set(end, (lanes.get(end) ?? 0) + 1);
          best.set(end, Math.max(best.get(end) ?? 1, tierOf(l)));
          ships.set(end, (ships.get(end) ?? 0) + (l.traffic ?? 0));
        }
      }
      return {
        id: 'systems', label: 'Systems',
        columns: ['Name', 'Name Language', 'Name Meaning', 'Star', 'Owner', tierNames(g.config).sector, tierNames(g.config).quadrant, 'Worlds', 'Habitable', 'Population (B)', 'Stations', 'Lanes', 'Best Lane', 'Traffic', 'Square', 'Notes'],
        rows: g.systems.map((s) => ({
          key: s.id,
          target: { type: 'system', id: s.id },
          cells: [
            s.name, ...named(starNote(g, s)), SPECTRAL_META[s.spectralClass].label, getSystemEmpires(s).map(owner).join(', '), region.get(s.sectorId) ?? '',
            region.get(s.quadrantId) ?? '', s.planets.length, s.planets.filter((p) => p.habitability >= 50).length,
            round(people(s)), s.stations.length, lanes.get(s.id) ?? 0,
            LANE_TIERS[(best.get(s.id) ?? 1) as 1 | 2 | 3 | 4].label, Math.round(ships.get(s.id) ?? 0), gridRef(g, s), s.lore,
          ],
        })),
      };
    }
  }
}

export const TABLE_TABS = [
  ['systems', 'Systems'], ['nations', 'Nations'], ['divisions', 'Divisions'], ['worlds', 'Worlds'], ['cities', 'Cities'], ['works', 'Works of Art'], ['wars', 'Wars'], ['treaties', 'Treaties'], ['plots', 'Secret Operations'], ['companies', 'Companies'], ['communities', 'Migrants'], ['pirates', 'Pirates'], ['armies', 'Armies'], ['ships', 'Ships'], ['species', 'Species'], ['languages', 'Languages'], ['faiths', 'Faiths'], ['people', 'Notable People'], ['houses', 'Houses'], ['technologies', 'Technologies'], ['routes', 'Routes'], ['wilds', 'Wild Space'], ['markers', 'Markers'],
] as const;

export function selectRows(table: Table, search: string, sortBy: number, descending: boolean): Row[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = table.rows.filter((r) => {
    const text = r.cells.join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const sign = descending ? -1 : 1;
  return rows.sort((a, b) => {
    const [x, y] = [a.cells[sortBy], b.cells[sortBy]];
    // Blanks go last whichever way the column is sorted
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }));
  });
}

export function toCSV(table: Table, rows: Row[]): string {
  const cell = (v: Cell) => {
    if (typeof v === 'number') return String(v);
    // Spreadsheets run cells that start like a formula, and names here can come from other people
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [table.columns, ...rows.map((r) => r.cells)].map((r) => r.map(cell).join(',')).join('\r\n');
}
