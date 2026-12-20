import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';
import { Invoice } from './invoice.entity';

@Entity('invoice_items')
export class InvoiceItem extends BaseEntity {

    @Index()
    @Column({ name: 'invoice_id', type: 'uuid' })

    invoiceId: string;

    @ManyToOne(() => Invoice, (invoice) => invoice.items, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'invoice_id' })

    invoice: Invoice;

    // The sales-by-product report groups items by product, and stock costing reads them too.
    @Index()
    @Column({ name: 'product_id', type: 'uuid' })
    productId: string;

    @Column()

    description: string;

    @Column({
         type: 'decimal',
         precision: 14,

         scale: 3,
         transformer: numeric,

    })
    quantity: number;

    @Column({

         name: 'unit_price',
         type: 'decimal',

         precision: 14,
         scale: 2,

         transformer: numeric,
    })

    unitPrice: number;

    @Column({

         name: 'unit_cost',
         type: 'decimal',

     precision: 14,
     scale: 2,

     default: 0,
     transformer: numeric,

})
unitCost: number;

@Column({

     name: 'discount_amount',
     type: 'decimal',
     precision: 14,
     scale: 2,

     default: 0,
     transformer: numeric,

})
discountAmount: number;

@Column({
     name: 'allocated_discount',
     type: 'decimal',
     precision: 14,
     scale: 2,
     default: 0,
     transformer: numeric,
})
allocatedDiscount: number;

@Column({
     name: 'returned_qty',
     type: 'decimal',
     precision: 14,
     scale: 3,
     default: 0,
     transformer: numeric,
})
returnedQty: number;

@Column({
     name: 'tax_rate',

     type: 'decimal',
     precision: 5,

     scale: 2,
     default: 14,

     transformer: numeric,
})

taxRate: number;

@Column({
     name: 'tax_amount',

     type: 'decimal',
     precision: 14,

     scale: 2,
     default: 0,
     transformer: numeric,

})
taxAmount: number;

@Column({

     name: 'line_total',
     type: 'decimal',

     precision: 14,
     scale: 2,

     transformer: numeric,

    })
    lineTotal: number;

}
