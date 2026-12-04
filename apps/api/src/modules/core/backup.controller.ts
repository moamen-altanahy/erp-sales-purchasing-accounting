import { Controller, Get, Header, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CoreService } from './core.service';

/** Tables that carry company_id directly; child tables are exported through their parent. */
const TENANT_TABLES = [
  'accounts', 'customers', 'suppliers', 'products', 'invoices', 'payments', 'journal_entries',
  'purchase_invoices', 'supplier_payments', 'sales_returns', 'inventory_movements', 'activity_logs', 'doc_sequences',
];
const CHILD_TABLES: Array<[string, string, string]> = [
  ['invoice_items', 'invoice_id', 'invoices'],
  ['journal_lines', 'entry_id', 'journal_entries'],
  ['purchase_items', 'purchase_id', 'purchase_invoices'],
  ['sales_return_items', 'return_id', 'sales_returns'],
];

@ApiTags('backup')
@ApiBearerAuth()
@Controller('backup')
export class BackupController {
  constructor(private ds: DataSource, private core: CoreService) {}

  /** Logical backup of the caller's company as JSON (password hashes are never exported). */
  @Get('export')
  @RequirePermissions(PERMISSIONS.BACKUP_MANAGE)
  @Header('Content-Type', 'application/json; charset=utf-8')
  async export(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: any) {
    const data: Record<string, any[]> = {};
    data.company = await this.ds.query(`SELECT * FROM companies WHERE id = $1`, [user.companyId]);
    for (const t of TENANT_TABLES) data[t] = await this.ds.query(`SELECT * FROM ${t} WHERE company_id = $1`, [user.companyId]);
    for (const [t, fk, parent] of CHILD_TABLES)
      data[t] = await this.ds.query(`SELECT c.* FROM ${t} c JOIN ${parent} p ON p.id = c.${fk} WHERE p.company_id = $1`, [user.companyId]);
    data.roles = await this.ds.query(`SELECT * FROM roles WHERE company_id = $1`, [user.companyId]);
    data.users = await this.ds.query(
      `SELECT id, email, full_name, phone, role_id, is_active, created_at FROM users WHERE company_id = $1`, [user.companyId]);
    await this.core.log(null, user as any, 'backup.export', 'company', user.companyId, 'تصدير نسخة احتياطية');
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="erp-backup-${stamp}.json"`);
    return { version: 1, exportedAt: new Date().toISOString(), companyId: user.companyId, tables: data };
  }
}
