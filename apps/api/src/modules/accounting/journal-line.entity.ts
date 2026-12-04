import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';

import { numeric } from '../../common/transformers/numeric.transformer';
import { JournalEntry } from './journal-entry.entity';

@Entity('journal_lines')
export class JournalLine extends BaseEntity {

    @Index()
    @Column({ name: 'entry_id', type: 'uuid' })

    entryId: string;

    @ManyToOne(() => JournalEntry, (e) => e.lines, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'entry_id' })
    entry: JournalEntry;

    @Index()
    @Column({ name: 'account_id', type: 'uuid' })

    accountId: string;

    @Column({ type: 'decimal', precision: 14, scale: 2, default: 0, transformer: numeric })
    debit: number;

    @Column({ type: 'decimal', precision: 14, scale: 2, default: 0, transformer: numeric })
    credit: number;

    @Column({ nullable: true }) description: string;

}
