import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocSequence } from './doc-sequence.entity';
import { ActivityLog } from './activity-log.entity';
import { CoreService } from './core.service';
import { ActivityController } from './activity.controller';
import { BackupController } from './backup.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([DocSequence, ActivityLog])],
  providers: [CoreService],
  controllers: [ActivityController, BackupController],
  exports: [CoreService, TypeOrmModule],
})
export class CoreModule {}
