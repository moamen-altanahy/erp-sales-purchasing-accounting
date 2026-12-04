import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ActivityLog } from './activity-log.entity';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

@ApiTags('activity')
@ApiBearerAuth()
@Controller('activity-logs')
export class ActivityController {
  constructor(@InjectRepository(ActivityLog) private repo: Repository<ActivityLog>) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  async list(
    @CurrentUser() user: AuthUser,
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: string,
  ) {
    const where: any = { companyId: user.companyId };
    if (entityType) where.entityType = entityType;
    if (action) where.action = action;
    return this.repo.find({
      where,
      order: { createdAt: 'DESC' },
      take: Math.min(Number(limit) || 100, 500),
    });
  }
}
