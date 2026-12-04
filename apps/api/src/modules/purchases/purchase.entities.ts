import { Entity, Column, Index, ManyToOne, OneToMany, JoinColumn } from 'typeorm';
import { BaseEntity, TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';
import { Supplier } from '../suppliers/supplier.entity';

export type PurchaseStatus = 'draft' | 'posted' | 'partially_paid' | 'paid' | 'cancelled';
const dec = (name: string, scale = 2) => ({ name, type: 'decimal' as const, precision: 14, scale, default: 0, transformer: numeric });

@Entity('purchase_invoices')
@Index(['companyId', 'number'], { unique: true })
export class PurchaseInvoice extends TenantEntity {
  @Column() number: string;
  @Column({ name: 'supplier_ref', nullable: true }) supplierRef: string;
  @Index() @Column({ name: 'supplier_id', type: 'uuid' }) supplierId: string;
  @ManyToOne(() => Supplier) @JoinColumn({ name: 'supplier_id' }) supplier: Supplier;
  @Column({ type: 'date' }) date: string;
  @Column({ name: 'due_date', type: 'date', nullable: true }) dueDate: string;
  @Column({ type: 'varchar', length: 20, default: 'draft' }) status: PurchaseStatus;
  @Column(dec('subtotal')) subtotal: number;
  @Column(dec('tax_total')) taxTotal: number;
  @Column(dec('total')) total: number;
  @Column(dec('paid_amount')) paidAmount: number;
  @Column({ nullable: true }) notes: string;
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true }) createdById: string;
  @OneToMany(() => PurchaseItem, (i) => i.purchase, { cascade: true, eager: true }) items: PurchaseItem[];
}

@Entity('purchase_items')
export class PurchaseItem extends BaseEntity {
  @Index() @Column({ name: 'purchase_id', type: 'uuid' }) purchaseId: string;
  @ManyToOne(() => PurchaseInvoice, (p) => p.items, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'purchase_id' }) purchase: PurchaseInvoice;
  @Column({ name: 'product_id', type: 'uuid' }) productId: string;
  @Column({ nullable: true }) description: string;
  @Column(dec('quantity', 3)) quantity: number;
  @Column(dec('unit_cost')) unitCost: number;
  @Column(dec('tax_rate')) taxRate: number;
  @Column(dec('tax_amount')) taxAmount: number;
  @Column(dec('line_total')) lineTotal: number;
}

@Entity('supplier_payments')
@Index(['companyId', 'number'], { unique: true })
export class SupplierPayment extends TenantEntity {
  @Column() number: string;
  @Column({ name: 'purchase_id', type: 'uuid' }) purchaseId: string;
  @ManyToOne(() => PurchaseInvoice) @JoinColumn({ name: 'purchase_id' }) purchase: PurchaseInvoice;
  @Column({ name: 'supplier_id', type: 'uuid' }) supplierId: string;
  @ManyToOne(() => Supplier) @JoinColumn({ name: 'supplier_id' }) supplier: Supplier;
  @Column({ type: 'date' }) date: string;
  @Column(dec('amount')) amount: number;
  @Column({ name: 'payment_method', type: 'varchar', length: 20 }) paymentMethod: string;
  @Column({ nullable: true }) reference: string;
  @Column({ name: 'is_cancelled', default: false }) isCancelled: boolean;
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true }) createdById: string;
}
