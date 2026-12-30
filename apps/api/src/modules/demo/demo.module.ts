import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ActivityLog } from '../core/activity-log.entity';
import { Product } from '../products/product.entity';
import { AccountingModule } from '../accounting/accounting.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { PaymentsModule } from '../payments/payments.module';
import { PurchasesModule } from '../purchases/purchases.module';
import { ReturnsModule } from '../returns/returns.module';
import { DemoController } from './demo.controller';
import { DemoSessionService } from './demo-session.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([ActivityLog, Product]),
        AccountingModule,
        InventoryModule,
        InvoicesModule,
        PaymentsModule,
        PurchasesModule,
        ReturnsModule,
        ConfigModule,
        JwtModule.registerAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (config: ConfigService) => ({
                secret: config.get<string>('JWT_SECRET') || 'dev-only-secret',
                signOptions: { expiresIn: '3h' },
            }),
        }),
    ],
    controllers: [DemoController],
    providers: [DemoSessionService],
})
export class DemoModule {}
