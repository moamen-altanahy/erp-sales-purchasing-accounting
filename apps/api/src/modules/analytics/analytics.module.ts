import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

/**
 * The analytics layer has no entities and no writes to business tables: it reads the analytics
 * views through the shared DataSource, so it cannot interfere with posting or with the cache keys
 * the ERP already invalidates.
 */
@Module({
  providers: [AnalyticsService],
  controllers: [AnalyticsController],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
