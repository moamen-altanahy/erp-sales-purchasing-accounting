import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Account } from './account.entity';
import { JournalEntry } from './journal-entry.entity';

import { JournalLine } from './journal-line.entity';
import { AccountingService } from './accounting.service';
import { AccountingController } from './accounting.controller';

@Module({
     imports: [TypeOrmModule.forFeature([Account, JournalEntry, JournalLine])],
     providers: [AccountingService],

     controllers: [AccountingController],
     exports: [AccountingService, TypeOrmModule],

})
export class AccountingModule {}
