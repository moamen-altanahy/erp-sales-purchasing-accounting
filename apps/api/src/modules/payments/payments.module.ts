import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './payment.entity';
import { Invoice } from '../invoices/invoice.entity';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
     imports: [
          TypeOrmModule.forFeature([Payment, Invoice]),

          AccountingModule,
     ],
     providers: [PaymentsService],
     controllers: [PaymentsController],

     exports: [PaymentsService, TypeOrmModule],
})
export class PaymentsModule {}
