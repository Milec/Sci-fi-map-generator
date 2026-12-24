import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { readShareHash, openShared, shareHash } from '../export/share';
import { recreate } from '../state/simJobs';
import { compareIn, onlyIn } from './compare';
import { generateGalaxy } from './generator';
import { nationsIn, withIntervention } from './interventions';

const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'WHATIF', systemsPerSubSector: 2, historyYears: 1000 };

describe('comparing two histories', () => {
  const a = generateGalaxy(config);
  const nation = nationsIn(a, 600)[0].nation;
  const changed = withIntervention(config, { year: 600, kind: 'split', nation: nation.id });
  const b = recreate(changed, [50, 25]);

  it('finds no difference before the change, and tells what came of it after', () => {
    expect(compareIn(a, b, 600)).toMatchObject({ nations: [], changed: new Set() });
    const later = compareIn(a, b, 1000);
    expect(later.changed.size).toBeGreaterThan(0);
    for (const n of later.nations) expect(n.a).not.toBe(n.b);
    const news = onlyIn(b, a, 600, 1000);
    expect(news.some((e) => e.changed)).toBe(true);
    expect(news.every((e) => e.year >= 600)).toBe(true);
    expect(onlyIn(a, a, 0, 1000)).toEqual([]);
  });

  it('puts the change, and the years simulated since, in the share link', () => {
    const shared = readShareHash(`#${shareHash(b)}`)!;
    expect(shared.advances).toEqual([50, 25]);
    const opened = openShared(shared);
    expect(opened.notice).toBeUndefined();
    expect(opened.galaxy.currentYear).toBe(1075);
    expect(readShareHash('#seed=X&changes=5.hasOwnProperty.a~x.war.a&further=1.-25.99999')).toMatchObject({ config: { seed: 'X' } });
    expect(readShareHash('#seed=X&changes=5.hasOwnProperty.a&further=1.-25.99999')!.advances).toBeUndefined();
  });
});
