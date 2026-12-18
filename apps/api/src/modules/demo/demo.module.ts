import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLog } from '../core/activity-log.entity';
import { DemoController } from './demo.controller';

@Module({
    imports: [TypeOrmModule.forFeature([ActivityLog])],
    controllers: [DemoController],
})
export class DemoModule {}
