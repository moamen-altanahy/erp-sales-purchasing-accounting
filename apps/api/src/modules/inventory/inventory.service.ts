import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { InventoryMovement, MovementType } from './inventory-movement.entity';
import { Product } from '../products/product.entity';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { CoreService } from '../core/core.service';

export interface MoveInput {
  companyId: string;
  productId: string;
  qty: number; // signed
  unitCost?: number;
  type: MovementType;
  refType?: string;
  refId?: string;
  date: string;
  userId?: string;
  note?: string;
}

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(InventoryMovement) private moves: Repository<InventoryMovement>,
    private ds: DataSource,
    private accounting: AccountingService,
    private core: CoreService,
  ) {}

  /**
   * The ONLY place that changes products.stock_qty. The UPDATE is conditional, so stock can never
   * go negative even when two requests race: the loser matches 0 rows and gets a clean error.
   */
  async move(m: EntityManager, i: MoveInput): Promise<number> {
    // Lock the product row FIRST. Two concurrent moves on the same product are then serialised by
    // Postgres, so the stock check below cannot be beaten by a racing transaction, and an
    // insufficient balance aborts the caller's whole transaction instead of silently continuing.
    const locked = await m.query(
      `SELECT stock_qty::float8 AS qty, name FROM products
        WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [i.productId, i.companyId],
    );
    if (!locked.length) throw new BadRequestException('أحد الأصناف غير موجود');
    const available = Number(locked[0].qty);
    if (available + Number(i.qty) < 0)
      throw new BadRequestException(`الرصيد غير كاف للصنف ${locked[0].name}. المتاح ${available}`);

    await m.query(`UPDATE products SET stock_qty = stock_qty + $1, updated_at = now() WHERE id = $2`, [
      i.qty,
      i.productId,
    ]);
    const after = await m.query(`SELECT stock_qty::float8 AS qty FROM products WHERE id = $1`, [i.productId]);
    const balance = Number(after[0].qty);
    await m.save(
      m.create(InventoryMovement, {
        companyId: i.companyId,
        productId: i.productId,
        type: i.type,
        quantity: i.qty,
        unitCost: i.unitCost ?? 0,
        balanceAfter: balance,
        refType: i.refType,
        refId: i.refId,
        note: i.note,
        date: i.date,
        createdById: i.userId,
      }),
    );
    return balance;
  }

  async list(companyId: string, q: { productId?: string; type?: string; from?: string; to?: string; limit?: string }) {
    const qb = this.moves
      .createQueryBuilder('mv')
      .where('mv.company_id = :companyId', { companyId });
    if (q.productId) qb.andWhere('mv.product_id = :p', { p: q.productId });
    if (q.type) qb.andWhere('mv.type = :t', { t: q.type });
    if (q.from) qb.andWhere('mv.date >= :f', { f: q.from });
    if (q.to) qb.andWhere('mv.date <= :to', { to: q.to });
    const rows = await qb.orderBy('mv.created_at', 'DESC').limit(Math.min(Number(q.limit) || 200, 1000)).getMany();
    const ids = [...new Set(rows.map((r) => r.productId))];
    const prods = ids.length ? await this.ds.getRepository(Product).findByIds(ids) : [];
    const nameOf = new Map(prods.map((p) => [p.id, p]));
    return rows.map((r) => ({ ...r, productName: nameOf.get(r.productId)?.name, sku: nameOf.get(r.productId)?.sku }));
  }

  /** Stock valuation report: qty x cost per product (what the ledger inventory account should equal). */
  async valuation(companyId: string) {
    const rows = await this.ds.query(
      `SELECT id, sku, name, stock_qty::float AS qty, cost::float AS cost,
              ROUND(stock_qty * cost, 2)::float AS value
         FROM products WHERE company_id = $1 AND is_active = true ORDER BY name`,
      [companyId],
    );
    const total = Math.round(rows.reduce((s: number, r: any) => s + Number(r.value), 0) * 100) / 100;
    return { rows, total };
  }

  /** Stock-count adjustment (+/-). Books the difference against the inventory account. */
  async adjust(
    user: { id: string; companyId: string; fullName?: string },
    dto: { productId: string; quantity: number; note?: string; date?: string },
  ) {
    if (!dto.quantity || Number(dto.quantity) === 0) throw new BadRequestException('الكمية مطلوبة');
    const date = dto.date || new Date().toISOString().slice(0, 10);
    const result = await this.ds.transaction(async (m) => {
      const p = await m.getRepository(Product).findOne({
        where: { id: dto.productId, companyId: user.companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!p) throw new NotFoundException('الصنف غير موجود');
      const qty = Number(dto.quantity);
      const balance = await this.move(m, {
        companyId: user.companyId, productId: p.id, qty, unitCost: p.cost,
        type: 'adjustment', refType: 'adjustment', date, userId: user.id, note: dto.note,
      });
      const value = Math.round(Math.abs(qty) * Number(p.cost) * 100) / 100;
      if (value > 0) {
        const inv = await this.accounting.accountByCode(user.companyId, ACC.INVENTORY, m);
        const adj = await this.accounting.accountByCode(user.companyId, ACC.INV_ADJUST, m);
        await this.accounting.createEntry(
          user.companyId, user.id,
          {
            date,
            description: `تسوية جرد ${p.name}`,
            lines: qty > 0
              ? [{ accountId: inv.id, debit: value, credit: 0 }, { accountId: adj.id, debit: 0, credit: value }]
              : [{ accountId: adj.id, debit: value, credit: 0 }, { accountId: inv.id, debit: 0, credit: value }],
          },
          { sourceType: 'inventory_adjustment', sourceId: p.id, autoPost: true },
          m,
        );
      }
      await this.core.log(m, user, 'inventory.adjust', 'product', p.id, `تسوية مخزون ${p.name}: ${qty}`);
      return { productId: p.id, balance };
    });
    return result;
  }
}
