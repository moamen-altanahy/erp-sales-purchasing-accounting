import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository, ILike, DataSource } from 'typeorm';
import { CoreService } from '../core/core.service';
import { Customer } from './customer.entity';

import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';

@Injectable()
export class CustomersService {

    constructor(@InjectRepository(Customer) private repo: Repository<Customer>, private ds: DataSource, private core: CoreService) {}

    async findAll(companyId: string, p: PaginationDto) {
        const where: any = { companyId };
        if (p.q) where.name = ILike(`%${p.q}%`);
        const [items, total] = await this.repo.findAndCount({

            where,
            order: { name: 'ASC' },

            skip: (p.page - 1) * Math.min(p.limit, 100),
            take: Math.min(p.limit, 100),

        });
        return { items, total, page: p.page, limit: p.limit };

    }

    async findOne(companyId: string, id: string) {

        const c = await this.repo.findOneBy({ id, companyId });
        if (!c) throw new NotFoundException('العميل غير موجود');

        return c;
    }

    async create(companyId: string, dto: CreateCustomerDto) {

        return this.ds.transaction(async (m) => {
      const code = dto.code || (await this.core.nextCode(m, companyId, 'CUST'));
      return m.save(m.create(Customer, { ...dto, code, companyId }));
    });
    }

    async update(companyId: string, id: string, dto: UpdateCustomerDto) {
        const c = await this.findOne(companyId, id);

        Object.assign(c, dto);
        return this.repo.save(c);
    }

    async remove(companyId: string, id: string) {

        const c = await this.findOne(companyId, id);
        c.isActive = false;
        await this.repo.save(c);
        return { deactivated: true };

    }

    private async nextCode(companyId: string) {
        const count = await this.repo.count({ where: { companyId } });

        return `CUST-${String(count + 1).padStart(4, '0')}`;
    }

}
