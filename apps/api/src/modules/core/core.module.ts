import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocSequence } from './doc-sequence.entity';
import { ActivityLog } from './activity-log.entity';
import { CoreService } from './core.service';
import { ActivityController } from './activity.controller';
import { BackupController } from './backup.controller';
import { HealthController } from './health.controller';
import { ErrorEvent } from './error-event.entity';
import { ErrorsController } from './errors.controller';
import { StatusController } from './status.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([DocSequence, ActivityLog, ErrorEvent])],
  providers: [CoreService],
  controllers: [ActivityController, BackupController, HealthController, ErrorsController, StatusController],
  exports: [CoreService, TypeOrmModule],
})
export class CoreModule {}
