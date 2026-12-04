import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { MemoryCache } from './memory-cache';

export const REDIS = 'REDIS_CLIENT';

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

                logging: ['error'],
               } as any),
          }),
     ],
     providers: [

          {
               provide: REDIS,
               inject: [ConfigService],
               useFactory: (cfg: ConfigService) =>
                process.env.REDIS_URL
                  ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 })
                  : process.env.CACHE_DRIVER === 'memory'
                  ? (new MemoryCache() as any)
                  : new Redis({ host: cfg.get('redis.host'), port: cfg.get('redis.port'),
maxRetriesPerRequest: 3 }),
          },
     ],

     exports: [REDIS],
})
export class DatabaseModule {}
