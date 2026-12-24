import type { StarSystem } from '../types/galaxy';

export interface SystemEmpireHolding {
  empireId: string;
  weight: number;
  planetCount: number;
  stationCount: number;
  populationBillions: number;
}

/**
 * Computes all nations with planetary colonies or orbital installations inside a star system,
 * sorted descending by local presence weight. Falls back to `sys.empireId` for claimed frontier
 * systems that have no colonies or stations yet.
 */
export function getSystemEmpireHoldings(sys: StarSystem): SystemEmpireHolding[] {
  const map = new Map<string, SystemEmpireHolding>();

  const ensure = (empId: string): SystemEmpireHolding => {
    let entry = map.get(empId);
    if (!entry) {
      entry = {
        empireId: empId,
        weight: 0,
        planetCount: 0,
        stationCount: 0,
        populationBillions: 0,
      };
      map.set(empId, entry);
    }
    return entry;
  };

  for (const p of sys.planets) {
    if (p.colonyEmpireId) {
      const h = ensure(p.colonyEmpireId);
      h.planetCount++;
      h.populationBillions += p.populationBillions;
      h.weight += 2.2 + Math.min(2.5, p.populationBillions / 6) + (p.isHomeworld ? 1.5 : 0);
    }
  }

  for (const st of sys.stations) {
    if (st.empireId) {
      const h = ensure(st.empireId);
      h.stationCount++;
      const stationWeight =
        st.type === 'Citadel' || st.type === 'DysonSwarm' || st.type === 'JumpGate' ? 1.6 : 1.0;
      h.weight += stationWeight;
    }
  }

  // Claimed frontier beacon with no colonized worlds or stations yet
  if (map.size === 0 && sys.empireId) {
    const h = ensure(sys.empireId);
    h.weight = 1.0;
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (b.planetCount !== a.planetCount) return b.planetCount - a.planetCount;
    return a.empireId.localeCompare(b.empireId);
  });
}

/**
 * Ordered list of all empire IDs with presence inside `sys` (primary controller first).
 */
export function getSystemEmpires(sys: StarSystem): string[] {
  return getSystemEmpireHoldings(sys).map((h) => h.empireId);
}

/** Whether one nation is among the holders of `sys`, without working out how large each share is. */
export const isPresentIn = (sys: StarSystem, empireId: string): boolean =>
  sys.planets.some((p) => p.colonyEmpireId === empireId) ||
  sys.stations.some((st) => st.empireId === empireId) ||
  (sys.empireId === empireId && !sys.planets.some((p) => p.colonyEmpireId) && !sys.stations.some((st) => st.empireId));

/**
 * True when 2 or more nations own planets or orbital installations in the same star system.
 */
export function isSharedSystem(sys: StarSystem): boolean {
  return getSystemEmpireHoldings(sys).length >= 2;
}

/**
 * Recomputes `sys.empireId` to reflect the majority/primary holding nation.
 * If the system has no colonized planets or owned stations, preserves `fallbackOwner`
 * (defaults to `null` when explicitly clearing holdings, or `sys.empireId` for frontier claims).
 */
export function computePrimarySystemOwner(
  sys: StarSystem,
  preserveClaimIfEmpty = true
): string | null {
  const holdings = getSystemEmpireHoldings(sys);
  if (holdings.length === 0) return null;
  // If holdings only came from sys.empireId fallback and preserveClaimIfEmpty is false
  const hasExplicitAssets =
    sys.planets.some((p) => p.colonyEmpireId !== null) ||
    sys.stations.some((st) => st.empireId !== null);
  if (!hasExplicitAssets) {
    return preserveClaimIfEmpty ? sys.empireId : null;
  }
  return holdings[0].empireId;
}

/**
 * Mutates `sys.empireId` in-place to match its primary holder (for simulation loops).
 */
export function syncSystemPrimaryOwner(sys: StarSystem, preserveClaimIfEmpty = true): string | null {
  const primary = computePrimarySystemOwner(sys, preserveClaimIfEmpty);
  sys.empireId = primary;
  if (!primary) sys.isCapital = false;
  return primary;
}

/**
 * Returns fractional territory influence weights (sum = 1) for every nation present in a star system.
 */
export function getSystemBorderShares(sys: StarSystem): { empireId: string; share: number }[] {
  const holdings = getSystemEmpireHoldings(sys);
  if (holdings.length === 0) return [];
  const total = holdings.reduce((s, h) => s + h.weight, 0) || 1;
  return holdings.map((h) => ({ empireId: h.empireId, share: h.weight / total }));
}
