import { Entity, Column, OneToMany, Index } from 'typeorm';
import { TenantEntity } from '../../common/entities/base.entity';

import { numeric } from '../../common/transformers/numeric.transformer';
import { JournalLine } from './journal-line.entity';

export type EntryStatus = 'draft' | 'posted' | 'void';

@Entity('journal_entries')
export class JournalEntry extends TenantEntity {

    @Index()
    @Column() number: string;

    @Index()

    @Column({ type: 'date' }) date: string;

    @Column({ nullable: true }) description: string;

    @Column({ name: 'source_type', nullable: true }) sourceType: string;
    @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId: string;

    @Column({ type: 'varchar', length: 10, default: 'draft' })

    status: EntryStatus;

    @Column({ name: 'total_debit', type: 'decimal', precision: 14, scale: 2, default: 0,

transformer: numeric })
    totalDebit: number;

    @Column({ name: 'total_credit', type: 'decimal', precision: 14, scale: 2, default: 0,

transformer: numeric })
    totalCredit: number;

    @Column({ name: 'created_by_id', type: 'uuid', nullable: true }) createdById: string;

    @OneToMany(() => JournalLine, (l) => l.entry, { cascade: true, eager: true })

    lines: JournalLine[];
}
