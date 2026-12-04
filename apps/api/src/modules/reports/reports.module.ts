import { Module } from '@nestjs/common';
import { ReportsService } from './reports.service';

import { ReportsController } from './reports.controller';

import { AccountingModule } from '../accounting/accounting.module';

@Module({
     imports: [AccountingModule],
     providers: [ReportsService],
     controllers: [ReportsController],

})
export class ReportsModule {}
