import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Invoice } from './invoice.entity';
import { InvoiceItem } from './invoice-item.entity';

import { Product } from '../products/product.entity';
import { Customer } from '../customers/customer.entity';
import { InvoicesService } from './invoices.service';
import { InvoicesController } from './invoices.controller';
import { InventoryModule } from "../inventory/inventory.module";
import { AccountingModule } from '../accounting/accounting.module';

@Module({
     imports: [
          TypeOrmModule.forFeature([Invoice, InvoiceItem, Product, Customer]),
          InventoryModule,
          AccountingModule,
     ],

     providers: [InvoicesService],
     controllers: [InvoicesController],
     exports: [InvoicesService, TypeOrmModule],
})

export class InvoicesModule {}
