import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

/** One row per (company, document kind, year). Incremented atomically. */
@Entity('doc_sequences')
@Index(['companyId', 'kind', 'year'], { unique: true })
export class DocSequence {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'company_id', type: 'uuid' }) companyId: string;
  @Column({ length: 20 }) kind: string;
  @Column({ type: 'int' }) year: number;
  @Column({ name: 'last_value', type: 'int', default: 0 }) lastValue: number;
}
