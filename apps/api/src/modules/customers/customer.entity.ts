import { Entity, Column, Index } from 'typeorm';

import { TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';

@Entity('customers')

@Index(['companyId', 'code'], { unique: true })
export class Customer extends TenantEntity {

    @Column() code: string;
    @Column() name: string;
    @Column({ nullable: true }) phone: string;
    @Column({ nullable: true }) email: string;
    @Column({ nullable: true }) address: string;

    @Column({ name: 'tax_number', nullable: true }) taxNumber: string;

    @Column({ name: 'credit_limit', type: 'decimal', precision: 14, scale: 2, default: 0,
transformer: numeric })

    creditLimit: number;

    @Column({ name: 'is_active', default: true }) isActive: boolean;
}
