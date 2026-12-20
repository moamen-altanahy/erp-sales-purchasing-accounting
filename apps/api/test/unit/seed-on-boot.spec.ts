import { seedIfRequested } from '../../src/main';

/**
 * The serverless entry builds the app itself and never runs bootstrap(), so the seed has to be
 * reachable from outside bootstrap. This pins the export and its guard.
 */
describe('seedIfRequested', () => {
    const original = process.env.SEED_ON_BOOT;
    afterEach(() => {
        if (original === undefined) delete process.env.SEED_ON_BOOT;
        else process.env.SEED_ON_BOOT = original;
    });

    it('is exported so the serverless entry can call it', () => {
        expect(typeof seedIfRequested).toBe('function');
    });

    it('does nothing at all when the flag is not true', async () => {
        delete process.env.SEED_ON_BOOT;
        const app: any = { get: () => { throw new Error('the app must not be touched'); } };
        await expect(seedIfRequested(app)).resolves.toBeUndefined();
    });
});
