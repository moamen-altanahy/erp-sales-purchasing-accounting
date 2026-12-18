import { Inject, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import Redis from 'ioredis';
import { REDIS } from '../../database/database.module';
import { ActivityLog } from './activity-log.entity';
import { requestStore } from '../../common/request-store';

@Injectable()
export class CoreService {
  constructor(private ds: DataSource, @Inject(REDIS) private redis: Redis) {}

  /**
   * Next gapless-per-transaction document number. The UPSERT takes a row lock,
   * so two concurrent transactions can never receive the same number.
   * Must be called with the EntityManager of the surrounding transaction.
   */
  async nextNumber(
    m: EntityManager,
    companyId: string,
    kind: 'INV' | 'JV' | 'REC' | 'PINV' | 'PAY' | 'SRET' | 'PRET',
    year = new Date().getFullYear(),
  ): Promise<string> {
    const rows = await m.query(
      `INSERT INTO doc_sequences (company_id, kind, year, last_value)
       VALUES ($1, $2, $3, 1)
       ON CONFLICT (company_id, kind, year)
       DO UPDATE SET last_value = doc_sequences.last_value + 1
       RETURNING last_value`,
      [companyId, kind, year],
    );
    const n = Number(rows[0].last_value);
    return `${kind}-${year}-${String(n).padStart(5, '0')}`;
  }

  /** Race-free running code such as CUST-0007 / SKU-0012 / SUP-0003 (never reused, never duplicated). */
  async nextCode(m: EntityManager, companyId: string, prefix: 'CUST' | 'SKU' | 'SUP'): Promise<string> {
    const rows = await m.query(
      `INSERT INTO doc_sequences (company_id, kind, year, last_value)
       VALUES ($1, $2, 0, 1)
       ON CONFLICT (company_id, kind, year)
       DO UPDATE SET last_value = doc_sequences.last_value + 1
       RETURNING last_value`,
      [companyId, prefix],
    );
    return `${prefix}-${String(Number(rows[0].last_value)).padStart(4, '0')}`;
  }

  async log(
    m: EntityManager | null,
    user: { id?: string; companyId: string; fullName?: string } | null,
    action: string,
    entityType?: string,
    entityId?: string,
    summary?: string,
    meta?: any,
    companyId?: string,
  ) {
    const mgr = m || this.ds.manager;
    await mgr.save(
      mgr.create(ActivityLog, {
        companyId: companyId || user?.companyId,
        userId: user?.id,
        userName: user?.fullName,
        action,
        entityType,
        entityId,
        summary,
        meta,
        ip: requestStore.getStore()?.ip,
        requestId: requestStore.getStore()?.requestId,
      }),
    );
  }

  /** Drop cached dashboard / report data for a company after any money movement. */
  async invalidateReports(companyId: string) {
    try {
      const keys = [
        ...(await this.redis.keys(`dashboard:${companyId}*`)),
        ...(await this.redis.keys(`sales:${companyId}:*`)),
      ];
      if (keys.length) await this.redis.del(...keys);
    } catch {
      /* cache is best-effort */
    }
  }
}
