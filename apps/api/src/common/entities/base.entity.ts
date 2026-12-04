import {
     PrimaryGeneratedColumn,
     CreateDateColumn,
     UpdateDateColumn,

     Column,
     Index,
} from 'typeorm';

export abstract class BaseEntity {
     @PrimaryGeneratedColumn('uuid')
     id: string;

     @CreateDateColumn({ name: 'created_at' })
     createdAt: Date;

     @UpdateDateColumn({ name: 'updated_at' })
     updatedAt: Date;
}

export abstract class TenantEntity extends BaseEntity {
     @Index()
     @Column({ name: 'company_id', type: 'uuid' })
     companyId: string;

}
