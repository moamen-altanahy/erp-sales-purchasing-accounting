import { Entity, Column, Index } from 'typeorm';
import { TenantEntity } from '../../common/entities/base.entity';

import { numeric } from '../../common/transformers/numeric.transformer';

@Entity('products')
@Index(['companyId', 'sku'], { unique: true })
export class Product extends TenantEntity {
    @Column() sku: string;
    @Column() name: string;

    @Column({ nullable: true }) category: string;
    @Column({ default: 'قطعة' }) unit: string;

    @Column({ type: 'decimal', precision: 14, scale: 2, default: 0, transformer: numeric })

    price: number;

    @Column({ type: 'decimal', precision: 14, scale: 2, default: 0, transformer: numeric })
    cost: number;

    @Column({ name: 'stock_qty', type: 'decimal', precision: 14, scale: 3, default: 0,

transformer: numeric })
    stockQty: number;

    @Column({ name: 'reorder_level', type: 'decimal', precision: 14, scale: 3, default: 0,
transformer: numeric })

    reorderLevel: number;

    @Column({ name: 'tax_rate', type: 'decimal', precision: 5, scale: 2, default: 14,
transformer: numeric })

    taxRate: number;

    @Column({ name: 'is_active', default: true }) isActive: boolean;
}
