import { Entity, Column } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { numeric } from '../../common/transformers/numeric.transformer';

@Entity('companies')

export class Company extends BaseEntity {
    @Column() name: string;

    @Column({ name: 'legal_name', nullable: true }) legalName: string;
    @Column({ name: 'tax_number', nullable: true }) taxNumber: string;
    @Column({ nullable: true }) phone: string;
    @Column({ nullable: true }) email: string;
    @Column({ nullable: true }) address: string;
    @Column({ default: 'EGP' }) currency: string;

    @Column({ name: 'tax_rate', type: 'decimal', precision: 5, scale: 2, default: 14,
transformer: numeric })

    taxRate: number;

    @Column({ name: 'fiscal_year_start', type: 'date', default: () => `DATE '2026-01-01'` })
    fiscalYearStart: string;

    @Column({ name: 'is_active', default: true }) isActive: boolean;

    /** A visitor's demo company: seeded for them, swept when it expires, never mixed with real books. */
    @Column({ name: 'is_demo', default: false }) isDemo: boolean;

    @Column({ name: 'demo_expires_at', type: 'timestamptz', nullable: true }) demoExpiresAt: Date | null;

    /** How many invoices the seed left in a trial company, so the write cap counts only the visitor. */
    @Column({ name: 'demo_seeded_invoices', type: 'int', default: 0 }) demoSeededInvoices: number;

}
