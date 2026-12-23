import type { Empire, Ethic, TechnologyId } from '../types/galaxy';
import type { HistoryContext } from './context';
import { pushEvent } from './context';

export interface TechEffects {
  /** Added to 1 to scale planetary capacity */
  food: number;
  ore: number;
  energy: number;
  industry: number;
  /** Added to 1 to scale battle strength */
  combat: number;
  /** Added to the chance of gaining a tech level each epoch */
  research: number;
  /** Extra frontier claims per epoch, as a chance */
  expansion: number;
  /** Points of stability */
  stability: number;
  /** Share of plague deaths prevented */
  medicine: number;
}

export interface TechnologyDef {
  name: string;
  minLevel: number;
  effects: Partial<TechEffects>;
  favoredBy?: Ethic;
  requires?: TechnologyId;
  summary: string;
  /** How the breakthrough is told when a nation is first in the galaxy to reach it */
  story: string;
}

export const TECHNOLOGIES: Record<TechnologyId, TechnologyDef> = {
  hydroponics: { name: 'Orbital Hydroponics', minLevel: 2, effects: { food: 0.12 }, summary: 'Food capacity +12%', story: 'Harvests no longer depended on seasons, soil, or a sun.' },
  deepCoreMining: { name: 'Deep-Core Mining', minLevel: 2, effects: { ore: 0.15 }, summary: 'Ore capacity +15%', story: 'Drills reached the mantles of worlds long written off as exhausted.' },
  shieldLattices: { name: 'Shield Lattices', minLevel: 3, effects: { combat: 0.08 }, favoredBy: 'Militarist', summary: 'Battle strength +8%', story: 'For the first time a warship could be hit and not die of it.' },
  fusionGrids: { name: 'Continental Fusion Grids', minLevel: 3, effects: { energy: 0.15 }, favoredBy: 'Materialist', summary: 'Energy capacity +15%', story: 'Power became cheap enough to stop metering.' },
  geneTailoring: { name: 'Gene Tailoring', minLevel: 4, effects: { medicine: 0.35, food: 0.05 }, summary: 'Plague deaths −35%, food capacity +5%', story: 'Physicians began to edit illness out before birth.' },
  quantumCouriers: { name: 'Quantum Couriers', minLevel: 5, effects: { stability: 4, expansion: 0.1 }, summary: 'Stability +4, faster expansion', story: 'News from the frontier now arrived the same day, and so did orders.' },
  nanoforges: { name: 'Nanoforges', minLevel: 6, effects: { industry: 0.15 }, favoredBy: 'Materialist', summary: 'Industrial capacity +15%', story: 'Factories shrank to the size of a room and never closed.' },
  phasedLances: { name: 'Phased Lances', minLevel: 6, requires: 'shieldLattices', effects: { combat: 0.12 }, favoredBy: 'Militarist', summary: 'Battle strength +12%', story: 'Every shield in the galaxy was obsolete by the end of the year.' },
  arcologies: { name: 'Arcology Engineering', minLevel: 8, effects: { stability: 3, industry: 0.05 }, favoredBy: 'Authoritarian', summary: 'Stability +3, city-worlds built twice as often', story: 'Architects stopped drawing buildings and began drawing cities.' },
  syntheticMinds: { name: 'Synthetic Minds', minLevel: 9, effects: { research: 0.1, industry: 0.1 }, favoredBy: 'Materialist', summary: 'Faster research, industry +10%, risk of a machine revolt', story: 'The new minds did everything asked of them, and asked almost nothing in return.' },
  psionicChoirs: { name: 'Psionic Choirs', minLevel: 9, effects: { stability: 6, combat: 0.05 }, favoredBy: 'Spiritualist', summary: 'Stability +6, battle strength +5%', story: 'Whole cities learned to dream together.' },
  livingHulls: { name: 'Living Hulls', minLevel: 11, requires: 'geneTailoring', effects: { combat: 0.12 }, favoredBy: 'Xenophile', summary: 'Battle strength +12%', story: 'Damaged ships now healed on the way home.' },
  stellarLifting: { name: 'Stellar Lifting', minLevel: 12, requires: 'fusionGrids', effects: { energy: 0.2, ore: 0.1 }, summary: 'Energy +20%, ore +10%', story: 'Engineers began to mine the stars themselves.' },
  jumpGates: { name: 'Jump Gate Theory', minLevel: 13, requires: 'quantumCouriers', effects: { expansion: 0.25 }, favoredBy: 'Xenophile', summary: 'Much faster expansion', story: 'Distance stopped being the thing that held empires together or kept them apart.' },
  mindUpload: { name: 'Mind Upload', minLevel: 15, requires: 'syntheticMinds', effects: { medicine: 0.4, research: 0.05 }, summary: 'Plague deaths −40%, faster research', story: 'Death became, for those who could pay, a matter of paperwork.' },
  realityAnchors: { name: 'Reality Anchors', minLevel: 17, requires: 'phasedLances', effects: { combat: 0.18, stability: 3 }, favoredBy: 'Authoritarian', summary: 'Battle strength +18%, stability +3', story: 'Space inside a fortress now obeyed whoever held the keys.' },
};

const TECH_IDS = Object.keys(TECHNOLOGIES) as TechnologyId[];

export function techEffects(emp: Pick<Empire, 'technologies'>): TechEffects {
  const sum: TechEffects = {
    food: 0, ore: 0, energy: 0, industry: 0, combat: 0, research: 0, expansion: 0, stability: 0, medicine: 0,
  };
  for (const { id } of emp.technologies ?? []) {
    const fx = TECHNOLOGIES[id]?.effects;
    if (!fx) continue;
    for (const key of Object.keys(fx) as (keyof TechEffects)[]) sum[key] += fx[key]!;
  }
  sum.medicine = Math.min(0.75, sum.medicine);
  return sum;
}

export const hasTech = (emp: Pick<Empire, 'technologies'>, id: TechnologyId) =>
  (emp.technologies ?? []).some((t) => t.id === id);

/** Every third level brings one technology, chosen to suit the nation, so no two master the same set. */
export function adoptTechnologies(ctx: HistoryContext, emp: Empire, year: number) {
  const known = (emp.technologies ??= []);
  for (let n = 0; n < 2 && known.length < Math.min(10, Math.floor((emp.techLevel + 1) / 3)); n++) {
    const options = TECH_IDS.filter((id) => {
      const { minLevel, requires } = TECHNOLOGIES[id];
      return minLevel <= emp.techLevel && !hasTech(emp, id) && (!requires || hasTech(emp, requires));
    });
    if (options.length === 0) return;
    const id = ctx.rng.pickWeighted(
      options.map((value) => {
        const def = TECHNOLOGIES[value];
        const favored = def.favoredBy && emp.ethics.includes(def.favoredBy);
        return { value, weight: favored ? 3 : 1 };
      })
    );
    known.push({ id, year });
    if (ctx.empires.some((e) => e !== emp && hasTech(e, id))) continue;
    const def = TECHNOLOGIES[id];
    pushEvent(ctx, year, 'technology', `First Mastery of ${def.name}`, `${emp.name} was the first in the galaxy to master ${def.name}. ${def.story}`, {
      empireId: emp.id,
      systemId: emp.capitalSystemId,
    });
  }
}
