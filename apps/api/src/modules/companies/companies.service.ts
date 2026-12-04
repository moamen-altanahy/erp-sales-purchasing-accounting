import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository, ILike } from 'typeorm';
import { Company } from './company.entity';

import { CreateCompanyDto, UpdateCompanyDto } from './dto/company.dto';
import { AccountingService } from '../accounting/accounting.service';

@Injectable()
export class CompaniesService {
    constructor(
        @InjectRepository(Company) private repo: Repository<Company>,

        private accounting: AccountingService,
    ) {}

    async findAll(q?: string) {

        return this.repo.find({
            where: q ? { name: ILike(`%${q}%`) } : {},

            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: string) {
        const c = await this.repo.findOneBy({ id });
        if (!c) throw new NotFoundException('الشركة غير موجودة');

        return c;
    }

    async create(dto: CreateCompanyDto) {
        const company = await this.repo.save(this.repo.create(dto));
        await this.accounting.seedChartOfAccounts(company.id);

        return company;
    }

    async update(id: string, dto: UpdateCompanyDto) {

        const company = await this.findOne(id);
        Object.assign(company, dto);

        return this.repo.save(company);
    }

    async toggle(id: string) {
        const company = await this.findOne(id);

        company.isActive = !company.isActive;
        return this.repo.save(company);

    }
}
