import { getSystemEmpires } from '../../sim/ownership';
import type { Empire, GalaxyData } from '../../types/galaxy';

export interface NationFigures {
  empire: Empire;
  age: number;
  systems: number;
  shared: number;
  /** Share of all claimed systems, in percent */
  share: number;
  rank: string;
  worlds: number;
  cityWorlds: number;
  population: number;
  stations: number;
  capital: string;
  homeworld: string;
  quadrants: string[];
  species: string;
}

/** The numbers a nation is listed and summed up by. */
export function nationFigures(g: GalaxyData, year: number, empires: Empire[] = g.empires): NationFigures[] {
  const quadrant = new Map(g.quadrants.map((q) => [q.id, q.name]));
  const species = new Map(g.species.map((s) => [s.id, s]));
  const byId = new Map(g.systems.map((s) => [s.id, s]));
  const claimed = Math.max(1, g.systems.filter((s) => s.empireId !== null).length);
  const land = new Map<string, { s: GalaxyData['systems'][number]; shared: boolean }[]>();
  for (const s of g.systems) {
    const holders = getSystemEmpires(s);
    for (const id of holders) land.set(id, [...(land.get(id) ?? []), { s, shared: holders.length >= 2 }]);
  }

  return empires.map((e) => {
    const held = land.get(e.id) ?? [];
    const worlds = held.flatMap(({ s }) => s.planets).filter((p) => p.colonyEmpireId === e.id);
    const share = Math.round((held.length / claimed) * 100);
    const capital = byId.get(e.capitalSystemId);
    const sp = species.get(e.speciesId);
    const home = capital?.planets.find((p) => p.id === sp?.homeworldPlanetId) ?? capital?.planets.find((p) => p.isHomeworld) ?? capital?.planets[0];
    return {
      empire: e,
      age: Math.max(0, (e.collapsedYear ?? Math.max(year, g.currentYear)) - e.foundedYear),
      systems: held.length,
      shared: held.filter((h) => h.shared).length,
      share,
      rank:
        e.status === 'Extinct' ? 'Extinct'
        : e.status === 'Fallen' ? 'Stagnant Power'
        : share >= 50 ? 'Galactic Hegemon'
        : share >= 28 ? 'Superpower'
        : share >= 12 ? 'Great Power'
        : held.length >= 4 ? 'Regional Power'
        : 'Minor Power',
      worlds: worlds.length,
      cityWorlds: worlds.filter((p) => p.biome === 'Ecumenopolis').length,
      population: worlds.reduce((n, p) => n + p.populationBillions, 0),
      stations: held.reduce((n, { s }) => n + s.stations.filter((st) => st.empireId === e.id).length, 0),
      capital: capital?.name ?? 'Unknown',
      homeworld: home?.name ?? 'Unknown',
      quadrants: [...new Set(held.flatMap(({ s }) => quadrant.get(s.quadrantId) ?? []))],
      species: sp?.name ?? 'Unknown',
    };
  });
}
