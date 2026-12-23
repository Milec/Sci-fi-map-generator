import { afterEach } from 'vitest';

// Generating galaxies keeps a worker busy for so long that its progress reports time out, and the run
// then fails with every test passing. A short pause after each test lets the reports through.
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
