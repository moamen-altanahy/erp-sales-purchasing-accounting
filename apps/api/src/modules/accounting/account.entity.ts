import { Entity, Column, Index } from 'typeorm';

import { TenantEntity } from '../../common/entities/base.entity';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

@Entity('accounts')
@Index(['companyId', 'code'], { unique: true })

export class Account extends TenantEntity {
    @Column() code: string;
    @Column() name: string;

    @Column({ type: 'varchar', length: 20 })

    type: AccountType;

    @Column({ name: 'parent_id', type: 'uuid', nullable: true })
    parentId: string;

    @Column({ name: 'is_group', default: false }) isGroup: boolean;

    @Column({ name: 'is_active', default: true }) isActive: boolean;
}
