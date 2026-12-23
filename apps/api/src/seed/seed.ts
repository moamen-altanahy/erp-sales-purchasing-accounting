import { INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { seedEdgeCases } from './edge-cases';
import { seedAnalyticsHistory } from './analytics-history';
import { seedDemoPurchases } from './demo-purchases';
import { PurchasesService } from '../modules/purchases/purchases.service';
import { DataSource, EntityManager } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Company } from '../modules/companies/company.entity';
import { User } from '../modules/users/user.entity';
import { Role } from '../modules/users/role.entity';
import { Customer } from '../modules/customers/customer.entity';
import { Supplier } from '../modules/suppliers/supplier.entity';
import { Product } from '../modules/products/product.entity';
import { ALL_PERMISSIONS, ROLE_TEMPLATES } from '../common/constants/permissions';
import { AccountingService, ACC } from '../modules/accounting/accounting.service';
import { InventoryService } from '../modules/inventory/inventory.service';
import { InvoicesService } from '../modules/invoices/invoices.service';
import { PaymentsService } from '../modules/payments/payments.service';

const CUSTOMER_NAMES = ['شركة النيل للتجارة', 'مؤسسة الأمل', 'مكتبة المعرفة', 'شركة الدلتا للتوريدات', 'محلات السلام', 'مؤسسة الفجر', 'شركة المنصورة للأجهزة', 'مكتب الهدى للخدمات', 'شركة طيبة للمقاولات', 'مؤسسة الواحة', 'شركة الأهرام للتجهيزات', 'مخازن الصفا', 'شركة النور للإلكترونيات', 'مؤسسة البركة', 'شركة سيناء للتوريد', 'مكتبة الشروق', 'شركة الإسكندرية للتسويق', 'مؤسسة الرحاب', 'شركة القاهرة للحلول المكتبية', 'محلات الأمانة', 'شركة الصعيد للتجارة', 'مؤسسة التقوى', 'شركة المحروسة', 'مخازن العاصمة', 'شركة الجيزة للأدوات'];
const SUPPLIER_NAMES = ['شركة الشرق للاستيراد', 'مصنع العبور للأجهزة', 'شركة الجملة للمستلزمات', 'مؤسسة المتحدة للتوريدات', 'شركة العاشر من رمضان للإلكترونيات'];
const PRODUCT_NAMES = ['شاشة 24 بوصة', 'لوحة مفاتيح لاسلكية', 'فأرة لاسلكية', 'طابعة ليزر', 'حبر طابعة أسود', 'ورق A4 (علبة)', 'هارد خارجي 1 تيرا', 'فلاش ميموري 64 جيجا', 'كابل HDMI', 'سماعة رأس', 'كاميرا ويب', 'شاحن لابتوب', 'ماوس باد', 'حامل لابتوب', 'راوتر واي فاي', 'مفتاح شبكة 8 منافذ', 'كابل شبكة 20 متر', 'بطارية UPS', 'ماسح ضوئي', 'آلة حاسبة مكتبية', 'دفتر محاسبة', 'أقلام حبر (علبة)', 'ملفات حفظ', 'دباسة مكتبية', 'كرسي مكتب', 'مكتب خشبي', 'خدمة صيانة سنوية', 'خدمة تركيب شبكة', 'خدمة دعم فني', 'خدمة تدريب مستخدمين'];
const SEED_KEY = 'base_seed_v1';

/**
 * Seeds the base data (companies, roles, users, chart of accounts, customers, products WITH opening-stock
 * journal entries) inside ONE transaction, and writes the "done" marker in that same transaction.
 * If anything fails, everything rolls back and the next start simply tries again - it can never
 * leave half a seed that counts itself as complete.
 */
export async function runSeed(app: INestApplicationContext) {
  const logger = new Logger('Seed');
  const ds = app.get(DataSource);
  const accounting = app.get(AccountingService);
  const inventory = app.get(InventoryService);

  await ds.query(`CREATE TABLE IF NOT EXISTS seed_state (key text PRIMARY KEY, done_at timestamptz NOT NULL DEFAULT now())`);
  const done = await ds.query(`SELECT 1 FROM seed_state WHERE key = $1`, [SEED_KEY]);
  if (done.length) {
    logger.log('Seed already completed');
  } else {
    await ds.transaction(async (m) => {
      await seedBase(m, accounting, inventory, logger);
      await m.query(`INSERT INTO seed_state (key) VALUES ($1)`, [SEED_KEY]);
    });
    logger.log('Base seed committed');
  }
  // Each step is independent: one company the step cannot handle must not stop the steps after it.
  // The staging database had a company with no manager, and an unguarded `manager.id` in the opening
  // invoices step aborted the whole seed - so the demo purchases never ran and nothing said why.
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e: any) {
      logger.error(`seed step "${name}" failed: ${e?.message || String(e)}`);
    }
  };
  await step('opening invoices', () => seedOpeningInvoices(app, ds, logger));
  await step('edge cases', () => seedEdgeCases(app, ds, logger));
  await step('demo purchases', () => seedDemoPurchases(ds, logger, app.get(PurchasesService)));
  await step('analytics history', () => seedAnalyticsHistory(app, ds, logger));
  await step('seed counts', () => logSeedCounts(ds, logger));
  logger.log('Login: admin@erp.local / Admin@123');
}

/**
 * Prints the row count of every table the seed fills, so a seed can be checked instead of assumed.
 * The same counts are readable at /api/demo/seed on a running deployment.
 */
const SEEDED_TABLES = ['companies', 'users', 'customers', 'suppliers', 'products', 'invoices', 'invoice_items', 'journal_entries', 'journal_lines', 'payments', 'inventory_movements', 'activity_logs'];

async function logSeedCounts(ds: DataSource, logger: Logger) {
  const parts: string[] = [];
  for (const t of SEEDED_TABLES) {
    const rows = await ds.query(`SELECT count(*)::int AS n FROM ${t}`);
    parts.push(`${t} ${rows[0].n}`);
  }
  logger.log(`Seed row counts: ${parts.join(', ')}`);
}

async function seedBase(m: EntityManager, accounting: AccountingService, inventory: InventoryService, logger: Logger) {
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  const companies = await m.save(Company, [
    m.create(Company, {
      name: 'شركة النيل للتجارة', legalName: 'شركة النيل للتجارة والتوزيع ش.م.م.', taxNumber: '123-456-789',
      phone: '01000000001', email: 'info@nile.local', address: 'القاهرة، مصر', currency: 'EGP', taxRate: 14, fiscalYearStart: '2026-01-01',
    } as any),
    m.create(Company, {
      name: 'شركة الإسكندرية للتوريدات', legalName: 'شركة الإسكندرية للتوريدات', taxNumber: '987-654-321',
      phone: '01000000002', email: 'info@alex.local', address: 'الإسكندرية، مصر', currency: 'EGP', taxRate: 14, fiscalYearStart: '2026-01-01',
    } as any),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  for (const company of companies) {
    await accounting.seedChartOfAccounts(company.id, m);
    const roles: Record<string, Role> = {};
    for (const [name, permissions] of Object.entries(ROLE_TEMPLATES)) {
      roles[name] = await m.save(Role, m.create(Role, { companyId: company.id, name, permissions, isSystem: name === 'مدير الشركة' }));
    }
    const prefix = company === companies[0] ? 'nile' : 'alex';
    const mk = (suffix: string, roleName: string, label: string) =>
      m.create(User, { companyId: company.id, email: `${prefix}.${suffix}@erp.local`, passwordHash, fullName: `${label} ${company.name}`, roleId: roles[roleName].id });
    await m.save(User, [mk('manager', 'مدير الشركة', 'مدير'), mk('accountant', 'محاسب', 'محاسب'), mk('sales', 'مندوب مبيعات', 'مندوب مبيعات')]);

    const customers: Customer[] = [];
    for (let i = 1; i <= 25; i++)
      customers.push(m.create(Customer, {
        companyId: company.id, code: `CUST-${String(i).padStart(4, '0')}`, name: CUSTOMER_NAMES[(i - 1) % CUSTOMER_NAMES.length],
        phone: `010${String(10000000 + i)}`, email: `customer${i}@example.com`, address: i % 2 ? 'الجيزة' : 'القاهرة', creditLimit: 50000,
      } as any));
    await m.save(Customer, customers);
    await m.query(`INSERT INTO doc_sequences (company_id, kind, year, last_value) VALUES ($1,'CUST',0,25) ON CONFLICT DO NOTHING`, [company.id]);

    const suppliers: Supplier[] = [];
    for (let i = 1; i <= 5; i++)
      suppliers.push(m.create(Supplier, { companyId: company.id, code: `SUP-${String(i).padStart(4, '0')}`, name: SUPPLIER_NAMES[(i - 1) % SUPPLIER_NAMES.length], phone: `011${String(20000000 + i)}`, address: 'القاهرة' } as any));
    await m.save(Supplier, suppliers);
    await m.query(`INSERT INTO doc_sequences (company_id, kind, year, last_value) VALUES ($1,'SUP',0,5) ON CONFLICT DO NOTHING`, [company.id]);

    const categories = ['إلكترونيات', 'خدمات', 'أجهزة', 'مستلزمات مكتبية'];
    const inv = await accounting.accountByCode(company.id, ACC.INVENTORY, m);
    const eq = await accounting.accountByCode(company.id, ACC.OPENING_EQUITY, m);
    let openingValue = 0;
    for (let i = 1; i <= 30; i++) {
      const stock = 100 + i * 3, cost = 60 + i * 15;
      const p = await m.save(Product, m.create(Product, {
        companyId: company.id, sku: `SKU-${String(i).padStart(4, '0')}`, name: PRODUCT_NAMES[(i - 1) % PRODUCT_NAMES.length],
        category: categories[i % categories.length], unit: 'قطعة', price: 100 + i * 25, cost, stockQty: 0, reorderLevel: 15, taxRate: 14,
      } as any));
      await inventory.move(m, { companyId: company.id, productId: p.id, qty: stock, unitCost: cost, type: 'opening', refType: 'product', refId: p.id, date: today, note: 'رصيد افتتاحي' });
      openingValue += stock * cost;
    }
    // ONE balanced opening entry for all opening stock: Dr Inventory / Cr Opening-balance equity
    await accounting.createEntry(
      company.id, null as any,
      { date: today, description: 'رصيد افتتاحي للمخزون', lines: [
        { accountId: inv.id, debit: openingValue, credit: 0 }, { accountId: eq.id, debit: 0, credit: openingValue } ] },
      { sourceType: 'opening_stock', autoPost: true }, m,
    );
    await m.query(`INSERT INTO doc_sequences (company_id, kind, year, last_value) VALUES ($1,'SKU',0,30) ON CONFLICT DO NOTHING`, [company.id]);
  }

  const superRole = await m.save(Role, m.create(Role, { companyId: null, name: 'Super Admin', permissions: ALL_PERMISSIONS, isSystem: true } as any));
  await m.save(User, m.create(User, {
    companyId: companies[0].id, email: 'admin@erp.local', passwordHash, fullName: 'مدير النظام', roleId: superRole.id, isSuperAdmin: true,
  } as any));
  logger.log('Base data staged (committing)');
}

/** Opening invoices go through the real service (stock, journal, payments), so the books are consistent. */
async function seedOpeningInvoices(app: INestApplicationContext, ds: DataSource, logger: Logger) {
  const count = Number(process.env.SEED_INVOICES ?? 40);
  if (count <= 0) return;
  const invoices = app.get(InvoicesService);
  const payments = app.get(PaymentsService);
  const companies = await ds.getRepository(Company).find({ order: { createdAt: 'ASC' } });
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const company of companies) {
    const existing = await ds.query(`SELECT count(*)::int c FROM invoices WHERE company_id = $1`, [company.id]);
    if (existing[0].c > 0) continue;
    const manager = await ds.getRepository(User).findOne({ where: { companyId: company.id, isSuperAdmin: false } });
    const customers = await ds.getRepository(Customer).find({ where: { companyId: company.id }, take: 25 });
    const products = await ds.getRepository(Product).find({ where: { companyId: company.id }, take: 30 });
    // A company can exist with no ordinary user, or with no customer or product yet. That is a state
    // to report, not an exception: `manager.id` on undefined used to abort the whole seed.
    if (!manager || !customers.length || !products.length) {
      logger.warn(`opening invoices skipped for ${company.name}: ${!manager ? 'no non-super-admin user' : !customers.length ? 'no customers' : 'no products'}`);
      continue;
    }
    const user = { id: manager.id, companyId: company.id, fullName: manager.fullName };
    for (let n = 0; n < count; n++) {
      const date = new Date(Date.now() - Math.floor(rnd() * 29) * 86400000).toISOString().slice(0, 10);
      // Real terms, not due-on-the-day: with dueDate = date every invoice is overdue the moment it is
      // issued, and the collections screen then tells a client that 100% of receivables are late.
      const terms = rnd() < 0.5 ? 15 : 30;
      const dueDate = new Date(Date.parse(`${date}T00:00:00Z`) + terms * 86400000).toISOString().slice(0, 10);
      const lines = 1 + Math.floor(rnd() * 3);
      const items = Array.from({ length: lines }, () => ({
        productId: products[Math.floor(rnd() * products.length)].id,
        quantity: 1 + Math.floor(rnd() * 5),
        discountAmount: rnd() < 0.2 ? 10 : 0,
      }));
      // merge duplicate products
      const merged = [...new Map(items.map((i) => [i.productId, i])).values()];
      try {
        const inv = await invoices.create(user, {
          customerId: customers[Math.floor(rnd() * customers.length)].id, date, dueDate,
          discount: rnd() < 0.15 ? 20 : 0, items: merged,
        } as any);
        if (rnd() < 0.85) {
          const posted = await invoices.post(user, inv.id);
          const r = rnd();
          if (r < 0.5) await payments.create(user, { invoiceId: inv.id, amount: Number(posted.total), date, paymentMethod: rnd() < 0.5 ? 'cash' : 'bank' } as any);
          else if (r < 0.7) await payments.create(user, { invoiceId: inv.id, amount: Math.round(Number(posted.total) * 0.4 * 100) / 100, date, paymentMethod: 'cash' } as any);
        }
      } catch (e: any) {
        logger.warn(`opening invoice skipped: ${e.message}`);
      }
    }
    logger.log(`Opening invoices created for ${company.name}`);
  }
}

if (require.main === module) {
  (async () => {
    const { AppModule } = await import('../app.module');
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['log', 'error', 'warn'] });
    await runSeed(app);
    await app.close();
  })().catch((e) => { console.error(e); process.exit(1); });
}
