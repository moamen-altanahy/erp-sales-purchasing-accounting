export const PERMISSIONS = {
     COMPANIES_READ: 'companies.read',

     COMPANIES_WRITE: 'companies.write',
     USERS_READ: 'users.read',

     USERS_WRITE: 'users.write',
     ROLES_READ: 'roles.read',
     ROLES_WRITE: 'roles.write',
     CUSTOMERS_READ: 'customers.read',
     CUSTOMERS_WRITE: 'customers.write',

     PRODUCTS_READ: 'products.read',
     PRODUCTS_WRITE: 'products.write',
     INVOICES_READ: 'invoices.read',
     INVOICES_WRITE: 'invoices.write',

     INVOICES_POST: 'invoices.post',
     INVOICES_DELETE: 'invoices.delete',
     PAYMENTS_READ: 'payments.read',
     PAYMENTS_WRITE: 'payments.write',

     ACCOUNTS_READ: 'accounts.read',
     ACCOUNTS_WRITE: 'accounts.write',
     ENTRIES_READ: 'entries.read',
     ENTRIES_WRITE: 'entries.write',

     ENTRIES_POST: 'entries.post',
     REPORTS_SALES: 'reports.sales',
     REPORTS_FINANCE: 'reports.finance',
     // Approving a proposed data fix is a write, so it is not the same thing as reading the finance
     // reports. Splitting them lets a demo account read the financial statements without also being
     // able to approve anything.
     REPORTS_APPROVE: 'reports.approve',
     DASHBOARD_VIEW: 'dashboard.view',
  SUPPLIERS_READ: 'suppliers.read',
  SUPPLIERS_WRITE: 'suppliers.write',
  PURCHASES_READ: 'purchases.read',
  PURCHASES_WRITE: 'purchases.write',
  PURCHASES_POST: 'purchases.post',
  RETURNS_READ: 'returns.read',
  RETURNS_WRITE: 'returns.write',
  INVENTORY_READ: 'inventory.read',
  AUDIT_READ: 'audit.read',
  BACKUP_MANAGE: 'backup.manage',
};

export const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_TEMPLATES: Record<string, string[]> = {
     'مدير الشركة': ALL_PERMISSIONS,
     'محاسب': [

        PERMISSIONS.DASHBOARD_VIEW,
        PERMISSIONS.CUSTOMERS_READ,
        PERMISSIONS.PRODUCTS_READ,
        PERMISSIONS.INVOICES_READ,

        PERMISSIONS.INVOICES_POST,
        PERMISSIONS.PAYMENTS_READ,
        PERMISSIONS.PAYMENTS_WRITE,
        PERMISSIONS.ACCOUNTS_READ,
        PERMISSIONS.ACCOUNTS_WRITE,

          PERMISSIONS.ENTRIES_READ,
          PERMISSIONS.ENTRIES_WRITE,

          PERMISSIONS.ENTRIES_POST,
          PERMISSIONS.REPORTS_FINANCE,
          PERMISSIONS.REPORTS_APPROVE,
        PERMISSIONS.SUPPLIERS_READ, PERMISSIONS.SUPPLIERS_WRITE,
        PERMISSIONS.PURCHASES_READ, PERMISSIONS.PURCHASES_WRITE, PERMISSIONS.PURCHASES_POST,
        PERMISSIONS.RETURNS_READ, PERMISSIONS.RETURNS_WRITE, PERMISSIONS.INVENTORY_READ,
          PERMISSIONS.REPORTS_SALES,
     ],

     'مندوب مبيعات': [
          PERMISSIONS.DASHBOARD_VIEW,
          PERMISSIONS.CUSTOMERS_READ,
          PERMISSIONS.CUSTOMERS_WRITE,

          PERMISSIONS.PRODUCTS_READ,
          PERMISSIONS.INVOICES_READ,
          PERMISSIONS.INVOICES_WRITE,
          PERMISSIONS.PAYMENTS_READ,

          PERMISSIONS.REPORTS_SALES,
     ],
     'مشاهد': [
          PERMISSIONS.DASHBOARD_VIEW,
          PERMISSIONS.CUSTOMERS_READ,
          PERMISSIONS.PRODUCTS_READ,
          PERMISSIONS.INVOICES_READ,

          PERMISSIONS.PAYMENTS_READ,
          PERMISSIONS.ACCOUNTS_READ,
          PERMISSIONS.ENTRIES_READ,
          PERMISSIONS.REPORTS_SALES,

     ],
};
