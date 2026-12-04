import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InventoryModule } from '../inventory/inventory.module';
import { AccountingModule } from '../accounting/accounting.module';
import { Product } from './product.entity';
import { ProductsService } from './products.service';

import { ProductsController } from './products.controller';

@Module({

     imports: [TypeOrmModule.forFeature([Product]), InventoryModule, AccountingModule],
     providers: [ProductsService],

     controllers: [ProductsController],
     exports: [TypeOrmModule, ProductsService],

})
export class ProductsModule {}
