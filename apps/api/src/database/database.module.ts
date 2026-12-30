import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { MemoryCache } from './memory-cache';
import { EnsureActivityLogColumns1797000000000 } from './migrations/1797000000000-ensure-activity-log-columns';
import { AnalyticsViews1797100000000 } from './migrations/1797100000000-analytics-views';
import { DemoColumns1797200000000 } from './migrations/1797200000000-demo-columns';

export const REDIS = 'REDIS_CLIENT';

/**
 * Which cache the app gets. Redis when it is configured, the in-process cache otherwise - and always
 * in-process on a serverless host, where a Redis client pointed at localhost:6379 can never connect
 * and would turn the health check red for a cache nobody asked for.
 */
export function cacheKind(env: NodeJS.ProcessEnv = process.env): 'redis' | 'memory' {
    if (env.REDIS_URL) return 'redis';
    if (env.CACHE_DRIVER === 'memory') return 'memory';
    if (env.VERCEL) return 'memory';
    return 'redis';
}

export function makeCache(cfg: ConfigService, env: NodeJS.ProcessEnv = process.env) {
    if (cacheKind(env) === 'memory') return new MemoryCache() as any;
    return env.REDIS_URL
        ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 })
        : new Redis({ host: cfg.get('redis.host'), port: cfg.get('redis.port'), maxRetriesPerRequest: 3 });
}

@Global()
@Module({
     imports: [
          TypeOrmModule.forRootAsync({

               inject: [ConfigService],
               useFactory: (cfg: ConfigService) => ({
                type: 'postgres',
                ...(process.env.DATABASE_URL
                  ? { url: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, extra: { max: 3 } }
                  : {
                      host: cfg.get('db.host'),
                      port: cfg.get('db.port'),
                      username: cfg.get('db.user'),
                      password: cfg.get('db.pass'),
                      database: cfg.get('db.name'),
                    }),

                autoLoadEntities: true,
                synchronize: process.env.DB_SYNC !== 'false',

                // A deployed database is never synchronised (DB_SYNC=false), so a column added to
                // an entity after the table was created has to arrive as a migration. Without
                // this, the app boots happily and every write that touches the new column fails
                // at runtime - which is exactly what happened to activity_logs.ip in production.
                migrations: [EnsureActivityLogColumns1797000000000, AnalyticsViews1797100000000, DemoColumns1797200000000],
                migrationsRun: process.env.RUN_MIGRATIONS !== 'false',
                migrationsTableName: 'schema_migrations',

                logging: ['error'],
               } as any),
          }),
     ],
     providers: [

          {
               provide: REDIS,
               inject: [ConfigService],
               useFactory: (cfg: ConfigService) => makeCache(cfg),
          },
     ],

     exports: [REDIS],
})
export class DatabaseModule {}
