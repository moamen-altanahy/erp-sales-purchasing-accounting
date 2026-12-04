import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Company } from './company.entity';

import { CompaniesService } from './companies.service';
import { CompaniesController } from './companies.controller';

import { AccountingModule } from '../accounting/accounting.module';

@Module({
     imports: [TypeOrmModule.forFeature([Company]), AccountingModule],
     providers: [CompaniesService],
     controllers: [CompaniesController],

     exports: [CompaniesService, TypeOrmModule],
})

export class CompaniesModule {}
