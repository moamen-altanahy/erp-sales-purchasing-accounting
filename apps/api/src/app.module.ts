import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { UsersModule } from './modules/users/users.module';
import { CustomersModule } from './modules/customers/customers.module';

import { ProductsModule } from './modules/products/products.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { AccountingModule } from './modules/accounting/accounting.module';

import { ReportsModule } from './modules/reports/reports.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';

import { CoreModule } from './modules/core/core.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { ReturnsModule } from './modules/returns/returns.module';
import { DemoModule } from './modules/demo/demo.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { UserThrottlerGuard } from './common/user-throttler.guard';

@Module({
     imports: [
          ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
          // 120 requests a minute per IP for the whole API; the login route sets its own tighter limit.
          ThrottlerModule.forRoot([
              {
                  name: 'default',
                  ttl: parseInt(process.env.THROTTLE_TTL_MS || '60000', 10),
                  limit: parseInt(process.env.THROTTLE_LIMIT || '120', 10),
              },
          ]),
          DatabaseModule,

          AuthModule,
          CompaniesModule,
          UsersModule,
          CustomersModule,
          ProductsModule,

          InvoicesModule,
          PaymentsModule,

          AccountingModule,
          ReportsModule,
    CoreModule,
    InventoryModule,
    SuppliersModule,
    PurchasesModule,
    ReturnsModule,
    DemoModule,
    AnalyticsModule,
     ],
     providers: [

          { provide: APP_GUARD, useClass: UserThrottlerGuard },
          { provide: APP_GUARD, useClass: JwtAuthGuard },
          { provide: APP_GUARD, useClass: PermissionsGuard },
     ],
})

export class AppModule {}
