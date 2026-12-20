import { Entity, Column, OneToMany, ManyToOne, JoinColumn, Index } from 'typeorm';

import { TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';

import { Customer } from '../customers/customer.entity';
import { InvoiceItem } from './invoice-item.entity';

export type InvoiceStatus =

    | 'draft'
    | 'posted'
    | 'partially_paid'
    | 'paid'
    | 'returned'
    | 'cancelled';

@Entity('invoices')

@Index(['companyId', 'number'], { unique: true })
@Index(['companyId', 'date'])
@Index(['companyId', 'status'])
// The aging report asks for open invoices of one company whose due date has passed, and the
// dashboard counts what is overdue; without this the planner reads every invoice of the company.
@Index(['companyId', 'dueDate', 'status'])
export class Invoice extends TenantEntity {

    @Column() number: string;

    @Index()
    @Column({ name: 'customer_id', type: 'uuid' })

    customerId: string;

    @ManyToOne(() => Customer)
    @JoinColumn({ name: 'customer_id' })

    customer: Customer;

    @Column({ type: 'date' })

    date: string;

    @Column({ name: 'due_date', type: 'date', nullable: true })
    dueDate: string;

    @Column({ type: 'varchar', length: 20, default: 'draft' })

    status: InvoiceStatus;

    @Column({
        type: 'decimal',

        precision: 14,
        scale: 2,

     default: 0,
     transformer: numeric,

})
subtotal: number;

@Column({

     type: 'decimal',
     precision: 14,

     scale: 2,
     default: 0,

     transformer: numeric,
})

discount: number;

@Column({
     name: 'tax_total',

     type: 'decimal',
     precision: 14,
     scale: 2,
     default: 0,
     transformer: numeric,

})
taxTotal: number;

@Column({

     type: 'decimal',
     precision: 14,

     scale: 2,
     default: 0,

     transformer: numeric,
})

total: number;

@Column({

     name: 'paid_amount',
     type: 'decimal',

     precision: 14,
     scale: 2,
     default: 0,
     transformer: numeric,

})
paidAmount: number;

    @Column({
        name: 'returned_amount',
        type: 'decimal',
        precision: 14,
        scale: 2,
        default: 0,
        transformer: numeric,
    })
    returnedAmount: number;

    @Column({ nullable: true })
    notes: string;

    @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
    createdById: string;

    @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
    postedAt: Date;

    @OneToMany(() => InvoiceItem, (item) => item.invoice, {

         cascade: true,
         eager: true,

    })
    items: InvoiceItem[];

}
