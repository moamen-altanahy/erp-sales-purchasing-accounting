import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Client and server errors kept in the database, so error tracking does not depend on a paid service. */
@Entity('error_events')
export class ErrorEvent {
    @PrimaryGeneratedColumn('uuid') id: string;

    @Column({ type: 'text' }) message: string;

    @Column({ type: 'text', nullable: true }) stack: string;

    @Column({ type: 'varchar', length: 512, nullable: true }) url: string;

    @Column({ name: 'user_agent', type: 'varchar', length: 512, nullable: true }) userAgent: string;

    @Column({ name: 'request_id', type: 'varchar', length: 128, nullable: true }) requestId: string;

    @Column({ type: 'varchar', length: 32, default: 'client' }) source: string;

    @Index()
    @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
