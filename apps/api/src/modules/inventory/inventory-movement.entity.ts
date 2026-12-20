import { Entity, Column, Index } from 'typeorm';
import { TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';

export type MovementType =
  | 'opening' | 'sale' | 'sale_cancel' | 'sale_return'
  | 'purchase' | 'purchase_cancel' | 'purchase_return' | 'adjustment';

@Entity('inventory_movements')
// Stock and valuation ask for one company's movements of one product up to a date.
@Index(['companyId', 'productId', 'date'])
export class InventoryMovement extends TenantEntity {
  @Index()
  @Column({ name: 'product_id', type: 'uuid' }) productId: string;
  @Column({ type: 'varchar', length: 20 }) type: MovementType;
  /** signed: + stock in, - stock out */
  @Column({ type: 'decimal', precision: 14, scale: 3, transformer: numeric }) quantity: number;
  @Column({ name: 'unit_cost', type: 'decimal', precision: 14, scale: 2, default: 0, transformer: numeric }) unitCost: number;
  @Column({ name: 'balance_after', type: 'decimal', precision: 14, scale: 3, transformer: numeric }) balanceAfter: number;
  @Column({ name: 'ref_type', nullable: true }) refType: string;
  @Column({ name: 'ref_id', type: 'uuid', nullable: true }) refId: string;
  @Column({ nullable: true }) note: string;
  @Column({ type: 'date' }) date: string;
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true }) createdById: string;
}
