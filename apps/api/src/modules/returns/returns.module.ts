import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { Column, DataSource, Entity, Index, JoinColumn, ManyToOne, OneToMany, Repository } from 'typeorm';
import { BaseEntity, TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';
import { Invoice } from '../invoices/invoice.entity';
import { InvoiceItem } from '../invoices/invoice-item.entity';
import { settledStatus } from '../invoices/invoice-status';
import { AccountingModule } from '../accounting/accounting.module';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';
import { CoreService } from '../core/core.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

const dec = (name: string, scale = 2) => ({ name, type: 'decimal' as const, precision: 14, scale, default: 0, transformer: numeric });

@Entity('sales_returns')
@Index(['companyId', 'number'], { unique: true })
export class SalesReturn extends TenantEntity {
  @Column() number: string;
  @Column({ name: 'invoice_id', type: 'uuid' }) invoiceId: string;
  @ManyToOne(() => Invoice) @JoinColumn({ name: 'invoice_id' }) invoice: Invoice;
  @Column({ name: 'customer_id', type: 'uuid' }) customerId: string;
  @Column({ type: 'date' }) date: string;
  @Column({ nullable: true }) reason: string;
  @Column(dec('net_total')) netTotal: number;
  @Column(dec('tax_total')) taxTotal: number;
  @Column(dec('total')) total: number;
  @Column(dec('refund_amount')) refundAmount: number;
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true }) createdById: string;
  @OneToMany(() => SalesReturnItem, (i) => i.salesReturn, { cascade: true, eager: true }) items: SalesReturnItem[];
}

@Entity('sales_return_items')
export class SalesReturnItem extends BaseEntity {
  @Index() @Column({ name: 'return_id', type: 'uuid' }) returnId: string;
  @ManyToOne(() => SalesReturn, (r) => r.items, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'return_id' }) salesReturn: SalesReturn;
  @Column({ name: 'invoice_item_id', type: 'uuid' }) invoiceItemId: string;
  @Column({ name: 'product_id', type: 'uuid' }) productId: string;
  @Column(dec('quantity', 3)) quantity: number;
  @Column(dec('unit_cost')) unitCost: number;
  @Column(dec('net')) net: number;
  @Column(dec('tax')) tax: number;
}

class ReturnItemDto {
  @IsUUID() invoiceItemId: string;
  @IsNumber() @Min(0.001) quantity: number;
}
class CreateReturnDto {
  @IsUUID() invoiceId: string;
  @IsDateString() date: string;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsIn(['cash', 'bank']) refundMethod?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ReturnItemDto) items: ReturnItemDto[];
}

const cents = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100);
const f = (c: number) => c / 100;

@Injectable()
export class ReturnsService {
  constructor(
    @InjectRepository(SalesReturn) private repo: Repository<SalesReturn>,
    private ds: DataSource, private accounting: AccountingService, private inventory: InventoryService, private core: CoreService,
  ) {}

  list(companyId: string) {
    return this.repo.find({ where: { companyId }, relations: ['invoice'], order: { date: 'DESC', createdAt: 'DESC' }, take: 300 });
  }
  async findOne(companyId: string, id: string) {
    const r = await this.repo.findOne({ where: { id, companyId }, relations: ['invoice'] });
    if (!r) throw new NotFoundException('المرتجع غير موجود');
    return r;
  }

  /**
   * Sales return (credit note): books Dr Sales returns + Dr VAT / Cr Receivable (or cash for the part already paid),
   * puts goods back in stock at their sale cost (Dr Inventory / Cr COGS) - all in one transaction.
   */
  async create(user: { id: string; companyId: string; fullName?: string }, dto: CreateReturnDto) {
    const companyId = user.companyId;
    const id = await this.ds.transaction(async (m) => {
      const locked = await m.query(`SELECT id FROM invoices WHERE id=$1 AND company_id=$2 FOR UPDATE`, [dto.invoiceId, companyId]);
      if (!locked.length) throw new NotFoundException('الفاتورة غير موجودة');
      const invoice = await m.findOneOrFail(Invoice, { where: { id: dto.invoiceId, companyId } });
      if (!['posted', 'partially_paid', 'paid'].includes(invoice.status))
        throw new BadRequestException('لا يمكن عمل مرتجع على هذه الفاتورة');
      let net = 0, tax = 0, cost = 0;
      const rows: SalesReturnItem[] = [];
      const seen = new Set<string>();
      for (const it of dto.items) {
        if (seen.has(it.invoiceItemId)) throw new BadRequestException('بند مكرر في المرتجع');
        seen.add(it.invoiceItemId);
        const line = invoice.items.find((x) => x.id === it.invoiceItemId);
        if (!line) throw new BadRequestException('بند غير تابع للفاتورة');
        const qty = Number(it.quantity);
        const remaining = Math.round((Number(line.quantity) - Number(line.returnedQty)) * 1000) / 1000;
        if (qty > remaining + 0.0001) throw new BadRequestException(`الكمية المرتجعة أكبر من المتاح للإرجاع (${remaining})`);
        const lineNet = cents(Number(line.lineTotal) - Number(line.taxAmount));
        const lineTax = cents(line.taxAmount);
        const prior = await m.query(
          `SELECT COALESCE(SUM(net),0)::float n, COALESCE(SUM(tax),0)::float t FROM sales_return_items WHERE invoice_item_id=$1`,
          [line.id],
        );
        let n: number, t: number;
        if (Math.abs(qty - remaining) < 0.0001) { n = lineNet - cents(prior[0].n); t = lineTax - cents(prior[0].t); }
        else { n = Math.round((lineNet * qty) / Number(line.quantity)); t = Math.round((lineTax * qty) / Number(line.quantity)); }
        net += n; tax += t; cost += cents(Number(line.unitCost) * qty);
        rows.push(m.create(SalesReturnItem, { invoiceItemId: line.id, productId: line.productId, quantity: qty, unitCost: line.unitCost, net: f(n), tax: f(t) }));
        await m.query(`UPDATE invoice_items SET returned_qty = returned_qty + $1 WHERE id=$2`, [qty, line.id]);
      }
      const total = net + tax;
      const outstanding = cents(Number(invoice.total) - Number(invoice.returnedAmount) - Number(invoice.paidAmount));
      const refund = Math.max(0, total - Math.max(outstanding, 0));
      const ret = await m.save(m.create(SalesReturn, {
        companyId, number: await this.core.nextNumber(m, companyId, 'SRET'), invoiceId: invoice.id, customerId: invoice.customerId,
        date: dto.date, reason: dto.reason, netTotal: f(net), taxTotal: f(tax), total: f(total), refundAmount: f(refund),
        createdById: user.id, items: rows,
      }));
      for (const r of rows) {
        await this.inventory.move(m, {
          companyId, productId: r.productId, qty: Number(r.quantity), unitCost: r.unitCost, type: 'sale_return',
          refType: 'sales_return', refId: ret.id, date: dto.date, userId: user.id, note: ret.number,
        });
      }
      const a = (code: string) => this.accounting.accountByCode(companyId, code, m);
      const [sr, vat, ar, cash, inv, cogs] = await Promise.all([a(ACC.SALES_RETURNS), a(ACC.VAT_PAYABLE), a(ACC.AR), a(dto.refundMethod === 'bank' ? ACC.BANK : ACC.CASH), a(ACC.INVENTORY), a(ACC.COGS)]);
      const lines: any[] = [{ accountId: sr.id, debit: f(net), credit: 0, description: `مردودات ${invoice.number}` }];
      if (tax > 0) lines.push({ accountId: vat.id, debit: f(tax), credit: 0, description: 'عكس ضريبة المبيعات' });
      if (total - refund > 0) lines.push({ accountId: ar.id, debit: 0, credit: f(total - refund), description: 'تخفيض مديونية العميل' });
      if (refund > 0) lines.push({ accountId: cash.id, debit: 0, credit: f(refund), description: 'رد نقدي للعميل' });
      await this.accounting.createEntry(companyId, user.id, { date: dto.date, description: `مرتجع مبيعات ${ret.number} للفاتورة ${invoice.number}`, lines },
        { sourceType: 'sales_return', sourceId: ret.id, autoPost: true }, m);
      if (cost > 0)
        await this.accounting.createEntry(companyId, user.id, { date: dto.date, description: `إرجاع مخزون ${ret.number}`,
          lines: [{ accountId: inv.id, debit: f(cost), credit: 0 }, { accountId: cogs.id, debit: 0, credit: f(cost) }] },
          { sourceType: 'sales_return_cogs', sourceId: ret.id, autoPost: true }, m);
      const returned = f(cents(Number(invoice.returnedAmount) + f(total)));
      // refunded cash reduces what the customer paid
      const paid = f(Math.max(0, cents(invoice.paidAmount) - refund));
      await m.update(Invoice, { id: invoice.id }, { returnedAmount: returned, paidAmount: paid, status: settledStatus(invoice.total, paid, returned) });
      await this.core.log(m, user, 'sales_return.create', 'sales_return', ret.id, `مرتجع ${ret.number} (${f(total)})`, { invoice: invoice.number });
      return ret.id;
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }
}

@ApiTags('returns')
@ApiBearerAuth()
@Controller('returns')
export class ReturnsController {
  constructor(private s: ReturnsService) {}
  @Get() @RequirePermissions(PERMISSIONS.RETURNS_READ)
  list(@CurrentUser() u: AuthUser) { return this.s.list(u.companyId); }
  @Get(':id') @RequirePermissions(PERMISSIONS.RETURNS_READ)
  one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.findOne(u.companyId, id); }
  @Post() @RequirePermissions(PERMISSIONS.RETURNS_WRITE)
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateReturnDto) { return this.s.create(u, dto); }
}

@Module({
  imports: [TypeOrmModule.forFeature([SalesReturn, SalesReturnItem, Invoice, InvoiceItem]), AccountingModule, InventoryModule],
  providers: [ReturnsService],
  controllers: [ReturnsController],
  exports: [ReturnsService],
})
export class ReturnsModule {}
