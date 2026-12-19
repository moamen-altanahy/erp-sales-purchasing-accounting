import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLog } from '../core/activity-log.entity';
import { Product } from '../products/product.entity';
import { DemoController } from './demo.controller';

@Module({
    imports: [TypeOrmModule.forFeature([ActivityLog, Product])],
    controllers: [DemoController],
})
export class DemoModule {}
