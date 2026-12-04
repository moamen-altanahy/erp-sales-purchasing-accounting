/** Small in-process cache with the subset of the Redis API the app uses. Used when REDIS_URL is not set (serverless hosting). */
export class MemoryCache {
  private store = new Map<string, { v: string; exp: number }>();
  async get(key: string) {
    const e = this.store.get(key);
    if (!e) return null;
    if (e.exp && e.exp < Date.now()) { this.store.delete(key); return null; }
    return e.v;
  }
  async set(key: string, value: string, mode?: string, ttl?: number) {
    this.store.set(key, { v: value, exp: mode === 'EX' && ttl ? Date.now() + ttl * 1000 : 0 });
    return 'OK';
  }
  async keys(pattern: string) {
    const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    return [...this.store.keys()].filter((k) => re.test(k));
  }
  async del(...keys: string[]) {
    let n = 0;
    for (const k of keys) if (this.store.delete(k)) n++;
    return n;
  }
}
