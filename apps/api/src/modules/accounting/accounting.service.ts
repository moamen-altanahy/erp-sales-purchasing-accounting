import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository, DataSource, EntityManager } from 'typeorm';
import { CoreService } from '../core/core.service';
import { Account } from './account.entity';

import { JournalEntry } from './journal-entry.entity';
import { JournalLine } from './journal-line.entity';

import { CreateAccountDto, CreateEntryDto, EntryQueryDto } from './dto/accounting.dto';

export const ACC = {
     CASH: '1110',
     BANK: '1120',
     AR: '1200',

     INVENTORY: '1300',
     AP: '2100',

     VAT_PAYABLE: '2200',
     CAPITAL: '3100',

     RETAINED: '3200',
     SALES: '4100',
     SALES_DISCOUNT: '4200',
     SALES_RETURNS: '4300',
     OPENING_EQUITY: '3300',
     VAT_INPUT: '1400',
     INV_ADJUST: '5300',

     COGS: '5100',
     ADMIN_EXPENSE: '5200',

};

export const DEFAULT_COA: Array<[string, string, string, boolean]> = [
     ['1000', 'الأصول', 'asset', true],

     ['1100', 'النقدية والبنوك', 'asset', true],
     ['1110', 'الصندوق', 'asset', false],

     ['1120', 'البنك', 'asset', false],
     ['1200', 'العملاء (ذمم مدينة)', 'asset', false],
     ['1300', 'المخزون', 'asset', false],
     ['1400', 'ضريبة القيمة المضافة (مدخلات)', 'asset', false],
     ['2000', 'الخصوم', 'liability', true],

     ['2100', 'الموردون (ذمم دائنة)', 'liability', false],
     ['2200', 'ضريبة القيمة المضافة المستحقة', 'liability', false],
     ['3000', 'حقوق الملكية', 'equity', true],

     ['3100', 'رأس المال', 'equity', false],
     ['3200', 'الأرباح المحتجزة', 'equity', false],
     ['3300', 'رصيد افتتاحي (مخزون)', 'equity', false],

     ['4000', 'الإيرادات', 'revenue', true],
     ['4100', 'إيرادات المبيعات', 'revenue', false],

     ['4200', 'خصومات المبيعات', 'revenue', false],
     ['4300', 'مردودات المبيعات', 'revenue', false],
     ['5000', 'المصروفات', 'expense', true],

     ['5100', 'تكلفة البضاعة المباعة', 'expense', false],
     ['5200', 'مصروفات إدارية وعمومية', 'expense', false],
     ['5300', 'فروقات جرد المخزون', 'expense', false],

];

export type EntryOpts = { sourceType?: string; sourceId?: string; autoPost?: boolean };

/** Entry statuses whose lines count in the books: posted entries and entries that were later reversed
 *  (the reversal is itself a posted entry, so the pair nets to zero). Drafts never count. */
export const LEDGER_STATUSES_SQL = `('posted','void')`;

const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

@Injectable()
export class AccountingService {
  constructor(
    @InjectRepository(Account) private accounts: Repository<Account>,
    @InjectRepository(JournalEntry) private entries: Repository<JournalEntry>,
    @InjectRepository(JournalLine) private lines: Repository<JournalLine>,
    private ds: DataSource,
    private core: CoreService,
  ) {}

  // ---------- Chart of accounts ----------
  async seedChartOfAccounts(companyId: string, m?: EntityManager) {
    const repo = m ? m.getRepository(Account) : this.accounts;
    const existing = await repo.count({ where: { companyId } });
    if (existing > 0) return;
    const map = new Map<string, string>();
    for (const [code, name, type, isGroup] of DEFAULT_COA) {
      let parentCode: string | null = null;
      if (!code.endsWith('000')) parentCode = code.endsWith('00') ? code[0] + '000' : code.slice(0, 2) + '00';
      const acc = await repo.save(
        repo.create({
          companyId, code, name, type: type as any, isGroup,
          parentId: parentCode ? map.get(parentCode) || null : null,
        }),
      );
      map.set(code, acc.id);
    }
  }

  listAccounts(companyId: string) {
    return this.accounts.find({ where: { companyId }, order: { code: 'ASC' } });
  }

  async createAccount(companyId: string, dto: CreateAccountDto) {
    const dup = await this.accounts.findOneBy({ companyId, code: dto.code });
    if (dup) throw new BadRequestException('رقم الحساب مستخدم');
    if (dto.parentId) {
      const parent = await this.accounts.findOneBy({ id: dto.parentId, companyId });
      if (!parent) throw new BadRequestException('الحساب الأب غير صالح');
    }
    return this.accounts.save(this.accounts.create({ ...dto, companyId } as any));
  }

  async accountByCode(companyId: string, code: string, m?: EntityManager) {
    const repo = m ? m.getRepository(Account) : this.accounts;
    const acc = await repo.findOneBy({ companyId, code });
    if (!acc) throw new NotFoundException(`الحساب ${code} غير موجود`);
    return acc;
  }

  // ---------- Journal entries ----------
  /**
   * Creates a balanced journal entry. When `m` is given the entry joins the caller's transaction
   * (invoice posting, payments, returns...), otherwise it runs in its own transaction.
   */
  async createEntry(
    companyId: string,
    userId: string,
    dto: CreateEntryDto,
    opts?: EntryOpts,
    m?: EntityManager,
  ): Promise<JournalEntry> {
    if (!m) return this.ds.transaction((tx) => this.createEntry(companyId, userId, dto, opts, tx));

    if (!dto.lines || dto.lines.length < 2) throw new BadRequestException('القيد يحتاج سطرين على الأقل');
    for (const l of dto.lines) {
      const d = Number(l.debit || 0), c = Number(l.credit || 0);
      if (d < 0 || c < 0) throw new BadRequestException('القيم السالبة غير مسموحة');
      if (d > 0 && c > 0) throw new BadRequestException('السطر الواحد لا يكون مدينا ودائنا معا');
    }
    const clean = dto.lines.filter((l) => Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0);
    if (clean.length < 2) throw new BadRequestException('القيد يحتاج سطرين على الأقل');
    const totalDebit = r2(clean.reduce((s, l) => s + Number(l.debit || 0), 0));
    const totalCredit = r2(clean.reduce((s, l) => s + Number(l.credit || 0), 0));
    if (Math.abs(totalDebit - totalCredit) > 0.009)
      throw new BadRequestException(`القيد غير متوازن: مدين ${totalDebit} / دائن ${totalCredit}`);
    if (totalDebit === 0) throw new BadRequestException('قيمة القيد صفر');

    // every account must belong to THIS company and be a posting (non-group) account
    const ids = [...new Set(clean.map((l) => l.accountId))];
    const accs = await m.getRepository(Account).find({ where: ids.map((id) => ({ id, companyId })) });
    if (accs.length !== ids.length) throw new BadRequestException('حساب غير صالح في القيد');
    if (accs.some((a) => a.isGroup || !a.isActive)) throw new BadRequestException('لا يمكن الترحيل على حساب رئيسي أو موقوف');

    const number = await this.core.nextNumber(m, companyId, 'JV');
    const entry = m.getRepository(JournalEntry).create({
      companyId,
      number,
      date: dto.date,
      description: dto.description,
      sourceType: opts?.sourceType,
      sourceId: opts?.sourceId,
      status: opts?.autoPost ? 'posted' : 'draft',
      totalDebit,
      totalCredit,
      createdById: userId,
    });
    entry.lines = clean.map((l) =>
      m.getRepository(JournalLine).create({
        accountId: l.accountId,
        debit: r2(Number(l.debit || 0)),
        credit: r2(Number(l.credit || 0)),
        description: l.description,
      }),
    );
    return m.save(entry);
  }

  async listEntries(companyId: string, q: EntryQueryDto) {
    const qb = this.entries
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.lines', 'l')
      .where('e.company_id = :companyId', { companyId });
    if (q.from) qb.andWhere('e.date >= :from', { from: q.from });
    if (q.to) qb.andWhere('e.date <= :to', { to: q.to });
    if (q.status) qb.andWhere('e.status = :status', { status: q.status });
    return qb.orderBy('e.date', 'DESC').addOrderBy('e.number', 'DESC').limit(500).getMany();
  }

  async postEntry(companyId: string, id: string) {
    return this.ds.transaction(async (m) => {
      const entry = await m.getRepository(JournalEntry).findOne({
        where: { id, companyId },
        lock: { mode: 'pessimistic_write' },
        loadEagerRelations: false,
      });
      if (!entry) throw new NotFoundException('القيد غير موجود');
      if (entry.status === 'posted') throw new BadRequestException('القيد مرحّل بالفعل');
      if (entry.status === 'void') throw new BadRequestException('لا يمكن ترحيل قيد ملغي');
      entry.status = 'posted';
      await m.update(JournalEntry, { id }, { status: 'posted' });
      return entry;
    });
  }

  /** Reverses a posted entry by creating an equal-and-opposite posted entry. */
  async voidEntry(companyId: string, id: string, userId: string, m?: EntityManager) {
    if (!m) return this.ds.transaction((tx) => this.voidEntry(companyId, id, userId, tx));
    const entry = await m.getRepository(JournalEntry).findOne({
      where: { id, companyId },
      relations: ['lines'],
      lock: { mode: 'pessimistic_write', tables: ['journal_entries'] },
    });
    if (!entry) throw new NotFoundException('القيد غير موجود');
    if (entry.status !== 'posted') throw new BadRequestException('يمكن عكس القيود المرحلة فقط');
    const reverse = await this.createEntry(
      companyId,
      userId,
      {
        date: new Date().toISOString().slice(0, 10),
        description: `عكس القيد ${entry.number}`,
        lines: entry.lines.map((line) => ({
          accountId: line.accountId,
          debit: Number(line.credit),
          credit: Number(line.debit),
          description: `عكس: ${line.description || entry.description || ''}`,
        })),
      },
      { sourceType: 'journal_reversal', sourceId: entry.id, autoPost: true },
      m,
    );
    await m.update(JournalEntry, { id: entry.id }, { status: 'void' });
    entry.status = 'void';
    return { entry, reverseEntry: reverse };
  }

  /** Reverse every still-posted entry that originated from one business document. */
  async voidBySource(companyId: string, sourceTypes: string[], sourceId: string, userId: string, m: EntityManager) {
    const rows: Array<{ id: string }> = await m.query(
      `SELECT id FROM journal_entries
        WHERE company_id = $1 AND source_id = $2 AND source_type = ANY($3) AND status = 'posted'
        ORDER BY created_at`,
      [companyId, sourceId, sourceTypes],
    );
    for (const r of rows) await this.voidEntry(companyId, r.id, userId, m);
    return rows.length;
  }

  // ---------- Reports built on the ledger ----------
  private dateFilter(params: any[], from?: string, to?: string, alias = 'e') {
    let sql = '';
    if (from) { params.push(from); sql += ` AND ${alias}.date >= $${params.length}`; }
    if (to) { params.push(to); sql += ` AND ${alias}.date <= $${params.length}`; }
    return sql;
  }

  /**
   * Trial balance. Only lines of posted (or reversed) entries are counted: the entry join is an
   * INNER join with the status test inside the aggregate subquery, so draft entries can never leak in.
   */
  async trialBalance(companyId: string, from?: string, to?: string) {
    const params: any[] = [companyId];
    const dateSql = this.dateFilter(params, from, to);
    const rows = await this.ds.query(
      `
      SELECT a.id, a.code, a.name, a.type,
             COALESCE(t.d, 0)::float AS "totalDebit",
             COALESCE(t.c, 0)::float AS "totalCredit",
             (COALESCE(t.d, 0) - COALESCE(t.c, 0))::float AS balance
      FROM accounts a
      LEFT JOIN (
        SELECT l.account_id, SUM(l.debit) d, SUM(l.credit) c
        FROM journal_lines l
        JOIN journal_entries e ON e.id = l.entry_id
        WHERE e.company_id = $1 AND e.status IN ('posted','void') ${dateSql}
        GROUP BY l.account_id
      ) t ON t.account_id = a.id
      WHERE a.company_id = $1 AND a.is_group = false
      ORDER BY a.code`,
      params,
    );
    return rows;
  }

  async trialBalanceSummary(companyId: string, from?: string, to?: string) {
    const rows = await this.trialBalance(companyId, from, to);
    const totalDebit = r2(rows.reduce((s: number, r: any) => s + Number(r.totalDebit), 0));
    const totalCredit = r2(rows.reduce((s: number, r: any) => s + Number(r.totalCredit), 0));
    return { rows, totalDebit, totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.005 };
  }

  async generalLedger(companyId: string, accountId: string, from?: string, to?: string) {
    const account = await this.accounts.findOneBy({ id: accountId, companyId });
    if (!account) throw new NotFoundException('الحساب غير موجود');
    const params: any[] = [companyId, accountId];
    const dateSql = this.dateFilter(params, from, to);
    const rows = await this.ds.query(
      `
      SELECT e.id, e.number, e.date, e.description, e.source_type AS "sourceType",
             l.debit::float, l.credit::float, l.description AS "lineDescription"
      FROM journal_lines l
      JOIN journal_entries e ON e.id = l.entry_id
      WHERE e.company_id = $1 AND l.account_id = $2 AND e.status IN ('posted','void') ${dateSql}
      ORDER BY e.date, e.number, l.created_at`,
      params,
    );
    let running = 0;
    return {
      account,
      rows: rows.map((row: any) => {
        running += Number(row.debit) - Number(row.credit);
        return { ...row, runningBalance: r2(running) };
      }),
    };
  }

  /** Income statement from the ledger (posted entries only). */
  async incomeStatement(companyId: string, from: string, to: string) {
    const rows = await this.ds.query(
      `
      SELECT a.code, a.name, a.type,
             COALESCE(SUM(l.credit - l.debit), 0)::float AS amount
      FROM accounts a
      LEFT JOIN (
        SELECT l.account_id, l.debit, l.credit
        FROM journal_lines l
        JOIN journal_entries e ON e.id = l.entry_id
        WHERE e.company_id = $1 AND e.status IN ('posted','void') AND e.date BETWEEN $2 AND $3
      ) l ON l.account_id = a.id
      WHERE a.company_id = $1 AND a.is_group = false AND a.type IN ('revenue','expense')
      GROUP BY a.id, a.code, a.name, a.type
      ORDER BY a.code`,
      [companyId, from, to],
    );
    // revenue accounts: credit-normal (amount = credit - debit); expense: debit-normal -> flip the sign
    const out = rows.map((r: any) => ({ ...r, amount: r.type === 'expense' ? -Number(r.amount) : Number(r.amount) }));
    const revenue = r2(out.filter((r: any) => r.type === 'revenue').reduce((s: number, r: any) => s + r.amount, 0));
    const expenses = r2(out.filter((r: any) => r.type === 'expense').reduce((s: number, r: any) => s + r.amount, 0));
    return { rows: out, revenue, expenses, netProfit: r2(revenue - expenses) };
  }

  /** Balance sheet as of a date: assets = liabilities + equity (+ current earnings). */
  async balanceSheet(companyId: string, asOf: string) {
    const rows: any[] = await this.ds.query(
      `
      SELECT a.code, a.name, a.type,
             COALESCE(SUM(l.debit - l.credit), 0)::float AS net_debit
      FROM accounts a
      LEFT JOIN (
        SELECT l.account_id, l.debit, l.credit
        FROM journal_lines l
        JOIN journal_entries e ON e.id = l.entry_id
        WHERE e.company_id = $1 AND e.status IN ('posted','void') AND e.date <= $2
      ) l ON l.account_id = a.id
      WHERE a.company_id = $1 AND a.is_group = false
      GROUP BY a.id, a.code, a.name, a.type
      ORDER BY a.code`,
      [companyId, asOf],
    );
    const assets = rows.filter((r) => r.type === 'asset').map((r) => ({ code: r.code, name: r.name, amount: r2(r.net_debit) }));
    const liabilities = rows.filter((r) => r.type === 'liability').map((r) => ({ code: r.code, name: r.name, amount: r2(-r.net_debit) }));
    const equity = rows.filter((r) => r.type === 'equity').map((r) => ({ code: r.code, name: r.name, amount: r2(-r.net_debit) }));
    const earnings = r2(
      -rows.filter((r) => r.type === 'revenue' || r.type === 'expense').reduce((s, r) => s + Number(r.net_debit), 0),
    );
    equity.push({ code: '—', name: 'أرباح (خسائر) الفترة', amount: earnings });
    const sum = (a: any[]) => r2(a.reduce((s, r) => s + r.amount, 0));
    const totalAssets = sum(assets), totalLiabilities = sum(liabilities), totalEquity = sum(equity);
    return {
      asOf,
      assets: assets.filter((r) => r.amount !== 0),
      liabilities: liabilities.filter((r) => r.amount !== 0),
      equity: equity.filter((r) => r.amount !== 0),
      totalAssets, totalLiabilities, totalEquity,
      balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.005,
    };
  }

  /** Cash-flow statement (direct method) from movements on cash and bank accounts. */
  async cashFlow(companyId: string, from: string, to: string) {
    const cashCodes = [ACC.CASH, ACC.BANK];
    const opening = await this.ds.query(
      `SELECT COALESCE(SUM(l.debit - l.credit), 0)::float AS bal
         FROM journal_lines l
         JOIN journal_entries e ON e.id = l.entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE e.company_id = $1 AND a.company_id = $1 AND a.code = ANY($2)
          AND e.status IN ('posted','void') AND e.date < $3`,
      [companyId, cashCodes, from],
    );
    const moves = await this.ds.query(
      `SELECT COALESCE(e.source_type, 'manual') AS source,
              COALESCE(SUM(l.debit), 0)::float AS inflow,
              COALESCE(SUM(l.credit), 0)::float AS outflow
         FROM journal_lines l
         JOIN journal_entries e ON e.id = l.entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE e.company_id = $1 AND a.company_id = $1 AND a.code = ANY($2)
          AND e.status IN ('posted','void') AND e.date BETWEEN $3 AND $4
        GROUP BY 1 ORDER BY 1`,
      [companyId, cashCodes, from, to],
    );
    const labels: Record<string, string> = {
      payment: 'تحصيلات من العملاء',
      supplier_payment: 'مدفوعات للموردين',
      payment_reversal: 'عكس تحصيلات',
      journal_reversal: 'قيود عكسية',
      sales_return: 'مرتجعات مبيعات (رد نقدي)',
      manual: 'قيود يدوية',
    };
    const lines = moves.map((r: any) => ({
      source: r.source,
      label: labels[r.source] || r.source,
      inflow: r2(r.inflow),
      outflow: r2(r.outflow),
      net: r2(r.inflow - r.outflow),
    }));
    const net = r2(lines.reduce((s: number, r: any) => s + r.net, 0));
    const openingBalance = r2(opening[0].bal);
    return { from, to, openingBalance, lines, netChange: net, closingBalance: r2(openingBalance + net) };
  }
}
