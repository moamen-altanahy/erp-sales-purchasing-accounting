import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Invoice } from './invoice.entity';
import { InvoiceItem } from './invoice-item.entity';
import { Product } from '../products/product.entity';
import { Customer } from '../customers/customer.entity';
import { CreateInvoiceDto, InvoiceQueryDto, InvoiceItemDto, UpdateInvoiceDto } from './dto/invoice.dto';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { InventoryService } from '../inventory/inventory.service';
import { MAX_INVOICES_PER_DEMO, DEMO_WRITE_CAP_MESSAGE } from '../demo/demo.constants';
import { CoreService } from '../core/core.service';
import { invoiceHtml } from './invoice-pdf';
import { einvoicePayload } from './einvoice';

type U = { id: string; companyId: string; fullName?: string };
const cents = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100);
const fromCents = (c: number) => c / 100;

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(Invoice) private invoices: Repository<Invoice>,
    @InjectRepository(InvoiceItem) private items: Repository<InvoiceItem>,
    @InjectRepository(Product) private products: Repository<Product>,
    @InjectRepository(Customer) private customers: Repository<Customer>,
    private accounting: AccountingService,
    private inventory: InventoryService,
    private core: CoreService,
    private ds: DataSource,
  ) {}

  async findAll(companyId: string, query: InvoiceQueryDto) {
    const qb = this.invoices
      .createQueryBuilder('invoice')
      .leftJoinAndSelect('invoice.customer', 'customer')
      .where('invoice.company_id = :companyId', { companyId });
    if (query.status) qb.andWhere('invoice.status = :status', { status: query.status });
    if (query.customerId) qb.andWhere('invoice.customer_id = :customerId', { customerId: query.customerId });
    if (query.from) qb.andWhere('invoice.date >= :from', { from: query.from });
    if (query.to) qb.andWhere('invoice.date <= :to', { to: query.to });
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const [list, total] = await qb
      .orderBy('invoice.date', 'DESC')
      .addOrderBy('invoice.number', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items: list, total, page, limit };
  }

  async findOne(companyId: string, id: string, m?: EntityManager) {
    const repo = m ? m.getRepository(Invoice) : this.invoices;
    const invoice = await repo.findOne({ where: { id, companyId }, relations: ['customer', 'items'] });
    if (!invoice) throw new NotFoundException('الفاتورة غير موجودة');
    return invoice;
  }

  private async lockInvoice(m: EntityManager, companyId: string, id: string) {
    const rows = await m.query(
      `SELECT id FROM invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [id, companyId],
    );
    if (!rows.length) throw new NotFoundException('الفاتورة غير موجودة');
    return this.findOne(companyId, id, m);
  }



  /** ETA e-invoice document (unsigned, not submitted) for a posted invoice. */
  async einvoice(companyId: string, id: string) {
    const invoice = await this.findOne(companyId, id);
    if (invoice.status === 'draft') throw new BadRequestException('لا يمكن إصدار فاتورة إلكترونية لمسودة');
    const [row] = await this.ds.query(
      `SELECT name, legal_name, tax_number, phone, email, address, currency FROM companies WHERE id = $1`,
      [companyId],
    );
    const company = row ? { ...row, legalName: row.legal_name, taxNumber: row.tax_number } : {};
    return einvoicePayload(invoice, company);
  }

  /** Printable A4 PDF of the invoice. Real HTML rendered by headless Chrome (Arabic + RTL are correct). */
  async renderPdf(companyId: string, id: string): Promise<Buffer> {
    const invoice = await this.findOne(companyId, id);
    const [row] = await this.ds.query(
      `SELECT name, legal_name, tax_number, phone, email, address, currency FROM companies WHERE id = $1`,
      [companyId],
    );
    const company = row ? { ...row, legalName: row.legal_name, taxNumber: row.tax_number } : {};
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const puppeteer = require('puppeteer-core');
    const browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      headless: true,
    });
    try {
      const page = await browser.newPage();
      await page.setContent(invoiceHtml(invoice, company), { waitUntil: 'load' });
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
      });
      return Buffer.from(pdf);
    } finally {
      await browser.close();
    }
  }

  /**
   * A demo company may only write so much before a visitor has to reset. Counted from the rows
   * themselves rather than a counter that can drift, and only for demo companies: a real company
   * is never capped.
   */
  private async assertDemoWriteAllowed(companyId: string) {
    const rows = await this.ds.query(`SELECT is_demo, demo_seeded_invoices FROM companies WHERE id = $1`, [companyId]);
    if (!rows[0]?.is_demo) return;
    const [{ n }] = await this.ds.query(`SELECT count(*)::int AS n FROM invoices WHERE company_id = $1`, [companyId]);
    // Counted against what the seed left, so the visitor gets their full allowance however busy
    // the seeded month looks, and the seed itself is never counted as the visitor's writing.
    const baseline = Number(rows[0].demo_seeded_invoices || 0);
    if (n >= baseline + MAX_INVOICES_PER_DEMO) throw new BadRequestException(DEMO_WRITE_CAP_MESSAGE);
  }

  async create(user: U, dto: CreateInvoiceDto) {
    const companyId = user.companyId;
    await this.assertDemoWriteAllowed(companyId);
    const saved = await this.ds.transaction(async (m) => {
      const customer = await m.getRepository(Customer).findOneBy({ id: dto.customerId, companyId, isActive: true });
      if (!customer) throw new BadRequestException('العميل غير صالح');
      const calc = await this.calculate(m, companyId, dto.items, dto.discount);
      const invoice = m.create(Invoice, {
        companyId,
        number: await this.core.nextNumber(m, companyId, 'INV'),
        customerId: dto.customerId,
        date: dto.date,
        dueDate: dto.dueDate || dto.date,
        notes: dto.notes,
        discount: calc.discount,
        subtotal: calc.subtotal,
        taxTotal: calc.taxTotal,
        total: calc.total,
        paidAmount: 0,
        returnedAmount: 0,
        status: 'draft',
        createdById: user.id,
        items: calc.items,
      });
      const s = await m.save(invoice);
      await this.core.log(m, user, 'invoice.create', 'invoice', s.id, `إنشاء فاتورة ${s.number}`, { total: s.total });
      return s;
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, saved.id);
  }

  async update(user: U, id: string, dto: UpdateInvoiceDto) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const invoice = await this.lockInvoice(m, companyId, id);
      if (invoice.status !== 'draft') throw new BadRequestException('يمكن تعديل الفواتير المسودة فقط');
      if (dto.customerId) {
        const customer = await m.getRepository(Customer).findOneBy({ id: dto.customerId, companyId, isActive: true });
        if (!customer) throw new BadRequestException('العميل غير صالح');
        invoice.customerId = dto.customerId;
      }
      // Any change to the lines OR to the invoice-level discount re-computes every line's tax and total.
      if (dto.items || dto.discount !== undefined) {
        const rows: InvoiceItemDto[] =
          dto.items ||
          invoice.items.map((i) => ({
            productId: i.productId, description: i.description, quantity: i.quantity,
            unitPrice: i.unitPrice, discountAmount: i.discountAmount, taxRate: i.taxRate,
          }));
        const headerDiscount = dto.discount !== undefined ? dto.discount : this.headerDiscountOf(invoice);
        const calc = await this.calculate(m, companyId, rows, headerDiscount);
        await m.delete(InvoiceItem, { invoiceId: invoice.id });
        invoice.items = calc.items.map((i) => Object.assign(i, { invoiceId: invoice.id }));
        invoice.subtotal = calc.subtotal;
        invoice.discount = calc.discount;
        invoice.taxTotal = calc.taxTotal;
        invoice.total = calc.total;
      }
      if (dto.date) invoice.date = dto.date;
      if (dto.dueDate !== undefined) invoice.dueDate = dto.dueDate;
      if (dto.notes !== undefined) invoice.notes = dto.notes;
      await m.save(invoice);
      await this.core.log(m, user, 'invoice.update', 'invoice', id, `تعديل فاتورة ${invoice.number}`);
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }

  private headerDiscountOf(invoice: Invoice) {
    return fromCents(invoice.items.reduce((s, i) => s + cents(i.allocatedDiscount || 0), 0));
  }

  /** Post: stock deduction + journal entries + status change in ONE transaction (all or nothing). */
  async post(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const invoice = await this.lockInvoice(m, companyId, id);
      if (invoice.status !== 'draft') throw new BadRequestException('الفاتورة ليست مسودة');

      for (const item of invoice.items) {
        const product = await m.getRepository(Product).findOneBy({ id: item.productId, companyId });
        if (!product) throw new BadRequestException('أحد الأصناف غير موجود');
        // cost is snapshotted at posting time, so COGS reflects the real cost on the day of sale
        item.unitCost = product.cost;
        await m.update(InvoiceItem, { id: item.id }, { unitCost: product.cost });
        await this.inventory.move(m, {
          companyId, productId: item.productId, qty: -Number(item.quantity), unitCost: product.cost,
          type: 'sale', refType: 'invoice', refId: invoice.id, date: invoice.date, userId: user.id,
          note: invoice.number,
        });
      }

      const receivable = await this.accounting.accountByCode(companyId, ACC.AR, m);
      const sales = await this.accounting.accountByCode(companyId, ACC.SALES, m);
      const vat = await this.accounting.accountByCode(companyId, ACC.VAT_PAYABLE, m);
      const salesDiscount = await this.accounting.accountByCode(companyId, ACC.SALES_DISCOUNT, m);
      const cogs = await this.accounting.accountByCode(companyId, ACC.COGS, m);
      const inventoryAcc = await this.accounting.accountByCode(companyId, ACC.INVENTORY, m);

      const lines: any[] = [
        { accountId: receivable.id, debit: invoice.total, credit: 0, description: `مديونية فاتورة ${invoice.number}` },
        { accountId: sales.id, debit: 0, credit: invoice.subtotal, description: `مبيعات فاتورة ${invoice.number}` },
      ];
      if (Number(invoice.discount) > 0)
        lines.push({ accountId: salesDiscount.id, debit: invoice.discount, credit: 0, description: `خصم فاتورة ${invoice.number}` });
      if (Number(invoice.taxTotal) > 0)
        lines.push({ accountId: vat.id, debit: 0, credit: invoice.taxTotal, description: `ضريبة فاتورة ${invoice.number}` });
      await this.accounting.createEntry(
        companyId, user.id,
        { date: invoice.date, description: `إثبات فاتورة مبيعات ${invoice.number}`, lines },
        { sourceType: 'sales_invoice', sourceId: invoice.id, autoPost: true },
        m,
      );

      const totalCost = fromCents(invoice.items.reduce((s, i) => s + cents(Number(i.unitCost) * Number(i.quantity)), 0));
      if (totalCost > 0) {
        await this.accounting.createEntry(
          companyId, user.id,
          {
            date: invoice.date,
            description: `تكلفة مبيعات الفاتورة ${invoice.number}`,
            lines: [
              { accountId: cogs.id, debit: totalCost, credit: 0, description: 'تكلفة البضاعة المباعة' },
              { accountId: inventoryAcc.id, debit: 0, credit: totalCost, description: 'تخفيض المخزون' },
            ],
          },
          { sourceType: 'invoice_cogs', sourceId: invoice.id, autoPost: true },
          m,
        );
      }

      await m.update(Invoice, { id: invoice.id }, { status: 'posted', postedAt: new Date() });
      await this.core.log(m, user, 'invoice.post', 'invoice', id, `ترحيل فاتورة ${invoice.number}`, { total: invoice.total });
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }

  /** Cancel: stock restore + reversal entries + status in ONE transaction. */
  async cancel(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const invoice = await this.lockInvoice(m, companyId, id);
      if (invoice.status === 'cancelled') throw new BadRequestException('الفاتورة ملغاة بالفعل');
      if (invoice.status === 'paid' || invoice.status === 'partially_paid' || Number(invoice.paidAmount) > 0)
        throw new BadRequestException('يجب إلغاء المدفوعات المرتبطة قبل إلغاء الفاتورة');
      if (invoice.status === 'returned' || Number(invoice.returnedAmount) > 0)
        throw new BadRequestException('لا يمكن إلغاء فاتورة لها مرتجعات');

      if (invoice.status === 'posted') {
        for (const item of invoice.items) {
          await this.inventory.move(m, {
            companyId, productId: item.productId, qty: Number(item.quantity), unitCost: item.unitCost,
            type: 'sale_cancel', refType: 'invoice', refId: invoice.id,
            date: new Date().toISOString().slice(0, 10), userId: user.id, note: invoice.number,
          });
        }
        await this.accounting.voidBySource(companyId, ['sales_invoice', 'invoice_cogs'], invoice.id, user.id, m);
      }
      await m.update(Invoice, { id: invoice.id }, { status: 'cancelled' });
      await this.core.log(m, user, 'invoice.cancel', 'invoice', id, `إلغاء فاتورة ${invoice.number}`);
    });
    await this.core.invalidateReports(companyId);
    return this.findOne(companyId, id);
  }

  async remove(user: U, id: string) {
    await this.ds.transaction(async (m) => {
      const invoice = await this.lockInvoice(m, user.companyId, id);
      if (invoice.status !== 'draft') throw new BadRequestException('يمكن حذف الفاتورة المسودة فقط');
      await m.remove(invoice);
      await this.core.log(m, user, 'invoice.delete', 'invoice', id, `حذف مسودة ${invoice.number}`);
    });
    await this.core.invalidateReports(user.companyId);
    return { deleted: true };
  }

  /**
   * Prices every line and spreads the invoice-level discount across the lines proportionally,
   * then recomputes EACH line's tax and total from its own discounted taxable base.
   * Works in integer cents so the invoice total always equals the sum of its lines.
   */
  async calculate(m: EntityManager, companyId: string, rows: InvoiceItemDto[], headerDiscount = 0) {
    if (!rows?.length) throw new BadRequestException('أضف بنداً واحداً على الأقل');
    const ids = [...new Set(rows.map((r) => r.productId))];
    const prods = await m.getRepository(Product).find({ where: ids.map((id) => ({ id, companyId, isActive: true })) });
    const byId = new Map(prods.map((p) => [p.id, p]));

    type Tmp = { row: InvoiceItemDto; product: Product; qty: number; price: number; gross: number; disc: number; net: number; rate: number };
    const tmp: Tmp[] = rows.map((row) => {
      const product = byId.get(row.productId);
      if (!product) throw new BadRequestException('أحد الأصناف غير صالح');
      const qty = Number(row.quantity);
      const price = Number(row.unitPrice ?? product.price);
      const gross = cents(qty * price);
      const disc = cents(row.discountAmount || 0);
      if (disc > gross) throw new BadRequestException(`خصم الصنف ${product.name} أكبر من قيمته`);
      return { row, product, qty, price, gross, disc, net: gross - disc, rate: Number(row.taxRate ?? product.taxRate ?? 0) };
    });

    const sumNet = tmp.reduce((s, t) => s + t.net, 0);
    const H = cents(headerDiscount || 0);
    if (H > sumNet) throw new BadRequestException('خصم الفاتورة أكبر من قيمة البنود');

    let allocatedSoFar = 0;
    const items: InvoiceItem[] = [];
    let subtotal = 0, lineDisc = 0, taxTotal = 0, total = 0;
    tmp.forEach((t, idx) => {
      const alloc = idx === tmp.length - 1 ? H - allocatedSoFar : sumNet > 0 ? Math.round((H * t.net) / sumNet) : 0;
      const allocClamped = Math.max(0, Math.min(alloc, t.net));
      allocatedSoFar += allocClamped;
      const taxable = t.net - allocClamped;
      const tax = Math.round((taxable * t.rate) / 100);
      subtotal += t.gross; lineDisc += t.disc; taxTotal += tax; total += taxable + tax;
      items.push(
        this.items.create({
          productId: t.product.id,
          description: t.row.description || t.product.name,
          quantity: t.qty,
          unitPrice: t.price,
          unitCost: t.product.cost,
          discountAmount: fromCents(t.disc),
          allocatedDiscount: fromCents(allocClamped),
          taxRate: t.rate,
          taxAmount: fromCents(tax),
          lineTotal: fromCents(taxable + tax),
          returnedQty: 0,
        }),
      );
    });
    const discount = lineDisc + allocatedSoFar;
    return {
      items,
      subtotal: fromCents(subtotal),
      discount: fromCents(discount),
      taxTotal: fromCents(taxTotal),
      total: fromCents(subtotal - discount + taxTotal),
    };
  }
}
