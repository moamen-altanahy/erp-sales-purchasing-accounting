import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PurchaseInvoice, PurchaseItem, SupplierPayment } from './purchase.entities';
import { Supplier } from '../suppliers/supplier.entity';
import { Product } from '../products/product.entity';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { InventoryService } from '../inventory/inventory.service';
import { CoreService } from '../core/core.service';

type U = { id: string; companyId: string; fullName?: string };
const cents = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100);
const f = (c: number) => c / 100;
const settled = (total: number, paid: number) =>
  paid >= total - 0.009 ? 'paid' : paid > 0.009 ? 'partially_paid' : 'posted';

export interface PurchaseDto {
  supplierId: string; date: string; dueDate?: string; supplierRef?: string; notes?: string;
  items: { productId: string; quantity: number; unitCost: number; taxRate?: number; description?: string }[];
}

@Injectable()
export class PurchasesService {
  constructor(
    @InjectRepository(PurchaseInvoice) private repo: Repository<PurchaseInvoice>,
    @InjectRepository(SupplierPayment) private pays: Repository<SupplierPayment>,
    private accounting: AccountingService,
    private inventory: InventoryService,
    private core: CoreService,
    private ds: DataSource,
  ) {}

  async list(companyId: string, status?: string) {
    const where: any = { companyId };
    if (status) where.status = status;
    return this.repo.find({ where, relations: ['supplier'], order: { date: 'DESC', number: 'DESC' }, take: 300 });
  }

  async findOne(companyId: string, id: string, m?: EntityManager) {
    const repo = m ? m.getRepository(PurchaseInvoice) : this.repo;
    const p = await repo.findOne({ where: { id, companyId }, relations: ['supplier', 'items'] });
    if (!p) throw new NotFoundException('فاتورة الشراء غير موجودة');
    return p;
  }

  private async lock(m: EntityManager, companyId: string, id: string) {
    const r = await m.query(`SELECT id FROM purchase_invoices WHERE id=$1 AND company_id=$2 FOR UPDATE`, [id, companyId]);
    if (!r.length) throw new NotFoundException('فاتورة الشراء غير موجودة');
    return this.findOne(companyId, id, m);
  }

  async create(user: U, dto: PurchaseDto) {
    const companyId = user.companyId;
    const id = await this.ds.transaction(async (m) => {
      const supplier = await m.getRepository(Supplier).findOneBy({ id: dto.supplierId, companyId, isActive: true });
      if (!supplier) throw new BadRequestException('المورد غير صالح');
      if (!dto.items?.length) throw new BadRequestException('أضف بنداً واحداً على الأقل');
      const ids = [...new Set(dto.items.map((i) => i.productId))];
      const prods = await m.getRepository(Product).find({ where: ids.map((pid) => ({ id: pid, companyId, isActive: true })) });
      if (prods.length !== ids.length) throw new BadRequestException('أحد الأصناف غير صالح');
      let sub = 0, tax = 0;
      const items = dto.items.map((i) => {
        if (!(Number(i.quantity) > 0) || Number(i.unitCost) < 0) throw new BadRequestException('كمية أو تكلفة غير صالحة');
        const net = cents(Number(i.quantity) * Number(i.unitCost));
        const rate = Number(i.taxRate ?? 14);
        const t = Math.round((net * rate) / 100);
        sub += net; tax += t;
        return m.create(PurchaseItem, {
          productId: i.productId, description: i.description, quantity: Number(i.quantity),
          unitCost: Number(i.unitCost), taxRate: rate, taxAmount: f(t), lineTotal: f(net + t),
        });
      });
      const p = await m.save(
        m.create(PurchaseInvoice, {
          companyId, number: await this.core.nextNumber(m, companyId, 'PINV'),
          supplierId: dto.supplierId, supplierRef: dto.supplierRef, date: dto.date, dueDate: dto.dueDate || dto.date,
          notes: dto.notes, subtotal: f(sub), taxTotal: f(tax), total: f(sub + tax), paidAmount: 0,
          status: 'draft', createdById: user.id, items,
        }),
      );
      await this.core.log(m, user, 'purchase.create', 'purchase', p.id, `إنشاء فاتورة شراء ${p.number}`);
      return p.id;
    });
    return this.findOne(companyId, id);
  }

  /** Post: stock in (moving-average cost) + journal (Dr Inventory, Dr VAT input / Cr Suppliers) atomically. */
  async post(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const p = await this.lock(m, companyId, id);
      if (p.status !== 'draft') throw new BadRequestException('الفاتورة ليست مسودة');
      for (const item of p.items) {
        const prod = await m.getRepository(Product).findOne({
          where: { id: item.productId, companyId }, lock: { mode: 'pessimistic_write' },
        });
        if (!prod) throw new BadRequestException('أحد الأصناف غير موجود');
        const oldQty = Number(prod.stockQty), oldCost = Number(prod.cost);
        const qty = Number(item.quantity);
        const newCost = Math.round(((oldQty * oldCost + qty * Number(item.unitCost)) / (oldQty + qty)) * 100) / 100;
        await m.update(Product, { id: prod.id }, { cost: newCost });
        await this.inventory.move(m, {
          companyId, productId: prod.id, qty, unitCost: Number(item.unitCost), type: 'purchase',
          refType: 'purchase', refId: p.id, date: p.date, userId: user.id, note: p.number,
        });
      }
      const inv = await this.accounting.accountByCode(companyId, ACC.INVENTORY, m);
      const vat = await this.accounting.accountByCode(companyId, ACC.VAT_INPUT, m);
      const ap = await this.accounting.accountByCode(companyId, ACC.AP, m);
      const lines: any[] = [{ accountId: inv.id, debit: p.subtotal, credit: 0, description: `مشتريات ${p.number}` }];
      if (Number(p.taxTotal) > 0) lines.push({ accountId: vat.id, debit: p.taxTotal, credit: 0, description: `ضريبة مدخلات ${p.number}` });
      lines.push({ accountId: ap.id, debit: 0, credit: p.total, description: `مستحق للمورد ${p.number}` });
      await this.accounting.createEntry(companyId, user.id,
        { date: p.date, description: `إثبات فاتورة شراء ${p.number}`, lines },
        { sourceType: 'purchase_invoice', sourceId: p.id, autoPost: true }, m);
      await m.update(PurchaseInvoice, { id: p.id }, { status: 'posted' });
      await this.core.log(m, user, 'purchase.post', 'purchase', id, `ترحيل فاتورة شراء ${p.number}`, { total: p.total });
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }

  async cancel(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const p = await this.lock(m, companyId, id);
      if (p.status === 'cancelled') throw new BadRequestException('الفاتورة ملغاة بالفعل');
      if (Number(p.paidAmount) > 0) throw new BadRequestException('يجب إلغاء مدفوعات المورد أولاً');
      if (p.status === 'posted') {
        for (const item of p.items) {
          // fails cleanly if the goods were already sold
          await this.inventory.move(m, {
            companyId, productId: item.productId, qty: -Number(item.quantity), unitCost: Number(item.unitCost),
            type: 'purchase_cancel', refType: 'purchase', refId: p.id, date: new Date().toISOString().slice(0, 10),
            userId: user.id, note: p.number,
          });
        }
        await this.accounting.voidBySource(companyId, ['purchase_invoice'], p.id, user.id, m);
      }
      await m.update(PurchaseInvoice, { id: p.id }, { status: 'cancelled' });
      await this.core.log(m, user, 'purchase.cancel', 'purchase', id, `إلغاء فاتورة شراء ${p.number}`);
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }

  listPayments(companyId: string) {
    return this.pays.find({ where: { companyId }, relations: ['purchase', 'supplier'], order: { date: 'DESC', createdAt: 'DESC' }, take: 300 });
  }

  async pay(user: U, dto: { purchaseId: string; amount: number; date: string; paymentMethod: string; reference?: string }) {
    const companyId = user.companyId;
    const id = await this.ds.transaction(async (m) => {
      const p = await this.lock(m, companyId, dto.purchaseId);
      if (!['posted', 'partially_paid'].includes(p.status)) throw new BadRequestException('الفاتورة غير متاحة للسداد');
      const amount = f(cents(dto.amount));
      if (!(amount > 0)) throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
      const outstanding = f(cents(Number(p.total) - Number(p.paidAmount)));
      if (amount > outstanding + 0.009) throw new BadRequestException(`المبلغ أكبر من المتبقي: ${outstanding.toFixed(2)}`);
      const pay = await m.save(m.create(SupplierPayment, {
        companyId, number: await this.core.nextNumber(m, companyId, 'PAY'), purchaseId: p.id, supplierId: p.supplierId,
        date: dto.date, amount, paymentMethod: dto.paymentMethod, reference: dto.reference, createdById: user.id,
      }));
      const paid = f(cents(Number(p.paidAmount) + amount));
      await m.update(PurchaseInvoice, { id: p.id }, { paidAmount: paid, status: settled(Number(p.total), paid) as any });
      const ap = await this.accounting.accountByCode(companyId, ACC.AP, m);
      const cash = await this.accounting.accountByCode(companyId, dto.paymentMethod === 'cash' ? ACC.CASH : ACC.BANK, m);
      await this.accounting.createEntry(companyId, user.id,
        { date: dto.date, description: `سداد ${pay.number} لفاتورة شراء ${p.number}`,
          lines: [{ accountId: ap.id, debit: amount, credit: 0 }, { accountId: cash.id, debit: 0, credit: amount }] },
        { sourceType: 'supplier_payment', sourceId: pay.id, autoPost: true }, m);
      await this.core.log(m, user, 'supplier_payment.create', 'supplier_payment', pay.id, `سداد ${pay.number} (${amount})`);
      return pay.id;
    });
    await this.core.invalidateReports(companyId);
    return this.pays.findOne({ where: { id }, relations: ['purchase', 'supplier'] });
  }

  async cancelPayment(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const row = await m.query(`SELECT purchase_id FROM supplier_payments WHERE id=$1 AND company_id=$2`, [id, companyId]);
      if (!row.length) throw new NotFoundException('سند السداد غير موجود');
      const p = await this.lock(m, companyId, row[0].purchase_id);
      const pay = await m.findOneByOrFail(SupplierPayment, { id, companyId });
      if (pay.isCancelled) throw new BadRequestException('السند ملغي بالفعل');
      await this.accounting.voidBySource(companyId, ['supplier_payment'], pay.id, user.id, m);
      await m.update(SupplierPayment, { id }, { isCancelled: true });
      const paid = Math.max(0, f(cents(Number(p.paidAmount) - Number(pay.amount))));
      if (p.status !== 'cancelled') await m.update(PurchaseInvoice, { id: p.id }, { paidAmount: paid, status: settled(Number(p.total), paid) as any });
      await this.core.log(m, user, 'supplier_payment.cancel', 'supplier_payment', id, `إلغاء سند سداد ${pay.number}`);
    });
    await this.core.invalidateReports(companyId);
    return this.pays.findOneBy({ id, companyId });
  }
}
