import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';

@Entity('roles')
export class Role extends BaseEntity {
    @Index()
    @Column({ name: 'company_id', type: 'uuid', nullable: true })

    companyId: string;

    @Column() name: string;

    @Column({ type: 'simple-array', default: '' })
    permissions: string[];

    @Column({ name: 'is_system', default: false })

    isSystem: boolean;
}
