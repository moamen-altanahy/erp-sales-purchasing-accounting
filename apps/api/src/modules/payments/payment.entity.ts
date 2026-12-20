import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';

import { TenantEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';
import { Invoice } from '../invoices/invoice.entity';
import { Customer } from '../customers/customer.entity';

export type PaymentMethod = 'cash' | 'bank' | 'card' | 'cheque';

@Entity('payments')
@Index(['companyId', 'number'], { unique: true })
@Index(['companyId', 'date'])
// Every invoice read sums its own payments, and the payment path locks by invoice.
@Index(['invoiceId'])

export class Payment extends TenantEntity {
    @Column()
    number: string;

    @Column({ name: 'invoice_id', type: 'uuid' })
    invoiceId: string;

    @ManyToOne(() => Invoice)
    @JoinColumn({ name: 'invoice_id' })
    invoice: Invoice;

    @Column({ name: 'customer_id', type: 'uuid' })
    customerId: string;

    @ManyToOne(() => Customer)
    @JoinColumn({ name: 'customer_id' })
    customer: Customer;

    @Column({ type: 'date' })

    date: string;

    @Column({
         type: 'decimal',
         precision: 14,
         scale: 2,

         transformer: numeric,
    })
    amount: number;

    @Column({ name: 'payment_method', type: 'varchar', length: 20 })
    paymentMethod: PaymentMethod;

    @Column({ nullable: true })
    reference: string;

    @Column({ nullable: true })
    notes: string;

    @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
    createdById: string;

    @Column({ name: 'is_cancelled', default: false })
    isCancelled: boolean;
}
