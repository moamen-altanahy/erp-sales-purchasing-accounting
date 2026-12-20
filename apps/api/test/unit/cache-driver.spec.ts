import { cacheKind } from '../../src/database/database.module';

/** The cache must never be a Redis client pointed at localhost on a host where nothing listens. */
describe('cache driver', () => {
    it('uses Redis when a URL is configured', () => {
        expect(cacheKind({ REDIS_URL: 'redis://example:6379' } as any)).toBe('redis');
    });

    it('uses Redis on a normal host with no driver set, which is where docker compose provides one', () => {
        expect(cacheKind({} as any)).toBe('redis');
    });

    it('uses the in-process cache on Vercel, where localhost Redis cannot exist', () => {
        expect(cacheKind({ VERCEL: '1' } as any)).toBe('memory');
    });

    it('honours CACHE_DRIVER=memory when no Redis URL is set', () => {
        expect(cacheKind({ CACHE_DRIVER: 'memory' } as any)).toBe('memory');
    });

    it('lets an explicit Redis URL win over CACHE_DRIVER, which is the order the app has always used', () => {
        expect(cacheKind({ CACHE_DRIVER: 'memory', REDIS_URL: 'redis://x:1' } as any)).toBe('redis');
    });
});
