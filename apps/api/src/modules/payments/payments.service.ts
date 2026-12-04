import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Payment } from './payment.entity';
import { CreatePaymentDto } from './dto/payment.dto';
import { Invoice } from '../invoices/invoice.entity';
import { settledStatus } from '../invoices/invoice-status';
import { AccountingService, ACC } from '../accounting/accounting.service';
import { CoreService } from '../core/core.service';

type U = { id: string; companyId: string; fullName?: string };

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment) private payments: Repository<Payment>,
    private accounting: AccountingService,
    private core: CoreService,
    private ds: DataSource,
  ) {}

  async list(companyId: string, invoiceId?: string) {
    const where: any = { companyId };
    if (invoiceId) where.invoiceId = invoiceId;
    return this.payments.find({
      where,
      relations: ['invoice', 'customer'],
      order: { date: 'DESC', createdAt: 'DESC' },
      take: 500,
    });
  }

  /** Collection: payment row + invoice update + journal entry in ONE transaction. */
  async create(user: U, dto: CreatePaymentDto) {
    const companyId = user.companyId;
    const id = await this.ds.transaction(async (m) => {
      const locked = await m.query(`SELECT id FROM invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`, [dto.invoiceId, companyId]);
      if (!locked.length) throw new NotFoundException('الفاتورة غير موجودة');
      const invoice = await m.findOneOrFail(Invoice, { where: { id: dto.invoiceId, companyId }, loadEagerRelations: false });
      if (!['posted', 'partially_paid'].includes(invoice.status))
        throw new BadRequestException('الفاتورة غير متاحة للتحصيل');
      const amount = Math.round(Number(dto.amount) * 100) / 100;
      if (!(amount > 0)) throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
      const outstanding = Math.round((Number(invoice.total) - Number(invoice.returnedAmount) - Number(invoice.paidAmount)) * 100) / 100;
      if (amount > outstanding + 0.009)
        throw new BadRequestException(`المبلغ أكبر من المتبقي على الفاتورة: ${outstanding.toFixed(2)}`);

      const payment = await m.save(
        m.create(Payment, {
          companyId,
          number: await this.core.nextNumber(m, companyId, 'REC'),
          invoiceId: invoice.id,
          customerId: invoice.customerId,
          date: dto.date,
          amount,
          paymentMethod: dto.paymentMethod,
          reference: dto.reference,
          notes: dto.notes,
          createdById: user.id,
        }),
      );
      const paid = Math.round((Number(invoice.paidAmount) + amount) * 100) / 100;
      await m.update(Invoice, { id: invoice.id }, {
        paidAmount: paid,
        status: settledStatus(invoice.total, paid, invoice.returnedAmount),
      });

      const debitAccount = await this.accounting.accountByCode(companyId, dto.paymentMethod === 'cash' ? ACC.CASH : ACC.BANK, m);
      const receivable = await this.accounting.accountByCode(companyId, ACC.AR, m);
      await this.accounting.createEntry(
        companyId, user.id,
        {
          date: dto.date,
          description: `تحصيل ${payment.number} للفاتورة ${invoice.number}`,
          lines: [
            { accountId: debitAccount.id, debit: amount, credit: 0, description: `تحصيل بطريقة ${dto.paymentMethod}` },
            { accountId: receivable.id, debit: 0, credit: amount, description: `تخفيض مديونية ${invoice.number}` },
          ],
        },
        { sourceType: 'payment', sourceId: payment.id, autoPost: true },
        m,
      );
      await this.core.log(m, user, 'payment.create', 'payment', payment.id, `تحصيل ${payment.number} (${amount})`, { invoice: invoice.number });
      return payment.id;
    });
    await this.core.invalidateReports(companyId);
    return this.payments.findOne({ where: { id }, relations: ['invoice', 'customer'] });
  }

  /** Cancel a collection: reversal entry + invoice recalculation in ONE transaction. */
  async cancel(user: U, id: string) {
    const companyId = user.companyId;
    await this.ds.transaction(async (m) => {
      const row = await m.query(`SELECT invoice_id FROM payments WHERE id = $1 AND company_id = $2`, [id, companyId]);
      if (!row.length) throw new NotFoundException('سند القبض غير موجود');
      await m.query(`SELECT id FROM invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`, [row[0].invoice_id, companyId]);
      const payment = await m.findOneByOrFail(Payment, { id, companyId });
      if (payment.isCancelled) throw new BadRequestException('السند ملغي بالفعل');
      const invoice = await m.findOneOrFail(Invoice, { where: { id: payment.invoiceId, companyId }, loadEagerRelations: false });

      await this.accounting.voidBySource(companyId, ['payment'], payment.id, user.id, m);
      const paid = Math.max(0, Math.round((Number(invoice.paidAmount) - Number(payment.amount)) * 100) / 100);
      await m.update(Payment, { id }, { isCancelled: true });
      if (invoice.status !== 'cancelled')
        await m.update(Invoice, { id: invoice.id }, {
          paidAmount: paid,
          status: settledStatus(invoice.total, paid, invoice.returnedAmount),
        });
      await this.core.log(m, user, 'payment.cancel', 'payment', id, `إلغاء سند ${payment.number}`);
    });
    await this.core.invalidateReports(companyId);
    return this.payments.findOneBy({ id, companyId });
  }
}
