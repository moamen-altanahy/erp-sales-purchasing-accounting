import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, ILike } from 'typeorm';
import { Product } from './product.entity';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { InventoryService } from '../inventory/inventory.service';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { CoreService } from '../core/core.service';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product) private repo: Repository<Product>,
    private ds: DataSource,
    private inventory: InventoryService,
    private accounting: AccountingService,
    private core: CoreService,
  ) {}

  async findAll(companyId: string, p: PaginationDto) {
    const where: any = { companyId };
    if (p.q) where.name = ILike(`%${p.q}%`);
    const [items, total] = await this.repo.findAndCount({
      where, order: { name: 'ASC' },
      skip: (p.page - 1) * Math.min(p.limit, 100), take: Math.min(p.limit, 100),
    });
    return { items, total, page: p.page, limit: p.limit };
  }

  async findOne(companyId: string, id: string) {
    const p = await this.repo.findOneBy({ id, companyId });
    if (!p) throw new NotFoundException('الصنف غير موجود');
    return p;
  }

  /**
   * Creating a product with an opening quantity now books the stock: an inventory movement AND a
   * journal entry (Dr Inventory / Cr Opening-balance equity), all in one transaction.
   */
  async create(user: { id: string; companyId: string; fullName?: string }, dto: CreateProductDto) {
    const companyId = user.companyId;
    return this.ds.transaction(async (m) => {
      const sku = dto.sku || (await this.core.nextCode(m, companyId, 'SKU'));
      const opening = Number(dto.stockQty || 0);
      const { stockQty, ...rest } = dto as any;
      const product = await m.save(m.create(Product, { ...rest, sku, companyId, stockQty: 0 }));
      if (opening > 0) {
        const date = new Date().toISOString().slice(0, 10);
        await this.inventory.move(m, {
          companyId, productId: product.id, qty: opening, unitCost: product.cost,
          type: 'opening', refType: 'product', refId: product.id, date, userId: user.id, note: 'رصيد افتتاحي',
        });
        const value = Math.round(opening * Number(product.cost) * 100) / 100;
        if (value > 0) {
          const inv = await this.accounting.accountByCode(companyId, ACC.INVENTORY, m);
          const eq = await this.accounting.accountByCode(companyId, ACC.OPENING_EQUITY, m);
          await this.accounting.createEntry(
            companyId, user.id,
            {
              date,
              description: `رصيد افتتاحي للصنف ${product.name}`,
              lines: [
                { accountId: inv.id, debit: value, credit: 0 },
                { accountId: eq.id, debit: 0, credit: value },
              ],
            },
            { sourceType: 'opening_stock', sourceId: product.id, autoPost: true },
            m,
          );
        }
      }
      await this.core.log(m, user, 'product.create', 'product', product.id, `إنشاء الصنف ${product.name}`);
      return m.findOneBy(Product, { id: product.id });
    });
  }

  async update(user: { id: string; companyId: string; fullName?: string }, id: string, dto: UpdateProductDto) {
    const p = await this.findOne(user.companyId, id);
    // stock is only changed through movements (invoices, purchases, returns, adjustments)
    const { stockQty, sku, ...rest } = dto as any;
    Object.assign(p, rest);
    const saved = await this.repo.save(p);
    await this.core.log(null, user, 'product.update', 'product', id, `تعديل الصنف ${p.name}`);
    return saved;
  }

  async remove(companyId: string, id: string) {
    const p = await this.findOne(companyId, id);
    p.isActive = false;
    await this.repo.save(p);
    return { deactivated: true };
  }

  lowStock(companyId: string) {
    return this.repo
      .createQueryBuilder('p')
      .where('p.company_id = :companyId', { companyId })
      .andWhere('p.stock_qty <= p.reorder_level')
      .andWhere('p.is_active = true')
      .orderBy('p.stock_qty', 'ASC')
      .limit(10)
      .getMany();
  }
}
