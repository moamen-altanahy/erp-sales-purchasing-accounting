import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';

import { Role } from './role.entity';
import { Company } from '../companies/company.entity';

@Entity('users')
export class User extends BaseEntity {
    @Index()
    @Column({ name: 'company_id', type: 'uuid' })

    companyId: string;

    @ManyToOne(() => Company, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'company_id' })

    company: Company;

    @Index({ unique: true })
    @Column() email: string;

    @Column({ name: 'password_hash' }) passwordHash: string;

    @Column({ name: 'full_name' }) fullName: string;
    @Column({ nullable: true }) phone: string;

    @Column({ name: 'role_id', type: 'uuid', nullable: true })
    roleId: string;

    @ManyToOne(() => Role, { eager: false })
    @JoinColumn({ name: 'role_id' })
    role: Role;

    @Column({ name: 'is_super_admin', default: false }) isSuperAdmin: boolean;

    @Column({ name: 'is_active', default: true }) isActive: boolean;
    @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true }) lastLoginAt: Date;

}
