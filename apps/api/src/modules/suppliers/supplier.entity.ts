import { Entity, Column, Index } from 'typeorm';
import { TenantEntity } from '../../common/entities/base.entity';

@Entity('suppliers')
@Index(['companyId', 'code'], { unique: true })
export class Supplier extends TenantEntity {
  @Column() code: string;
  @Column() name: string;
  @Column({ nullable: true }) phone: string;
  @Column({ nullable: true }) email: string;
  @Column({ nullable: true }) address: string;
  @Column({ name: 'tax_number', nullable: true }) taxNumber: string;
  @Column({ name: 'is_active', default: true }) isActive: boolean;
}
