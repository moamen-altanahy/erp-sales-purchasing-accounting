import { Entity, Column, Index } from 'typeorm';
import { TenantEntity } from '../../common/entities/base.entity';

@Entity('activity_logs')
// The audit list and the demo's own read both ask for one company's rows, newest first.
@Index(['companyId', 'createdAt'])
export class ActivityLog extends TenantEntity {
  @Index()
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId: string;
  @Column({ name: 'user_name', nullable: true }) userName: string;
  @Column() action: string;
  @Column({ name: 'entity_type', nullable: true }) entityType: string;
  @Column({ name: 'entity_id', nullable: true }) entityId: string;
  @Column({ nullable: true }) summary: string;
  @Column({ type: 'jsonb', nullable: true }) meta: any;
  @Column({ name: 'ip', type: 'varchar', length: 64, nullable: true }) ip: string;
  @Index()
  @Column({ name: 'request_id', type: 'varchar', length: 128, nullable: true }) requestId: string;
}
