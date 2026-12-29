import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, ArrayMaxSize, MinLength, MaxLength } from 'class-validator';
import { Response } from 'express';
import { AnalyticsService } from './analytics.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

class RejectFixesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  proposalIds: string[];

  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'اكتب سبب الرفض: قرار بلا سبب لا يُسجَّل في سجل النشاط' })
  @MaxLength(300, { message: 'سبب الرفض ٣٠٠ حرف كحد أقصى' })
  reason?: string;
}

class ApplyFixesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  proposalIds: string[];

  @IsOptional()
  @IsString()
  note?: string;
}

/**
 * The read-only analytics layer. Reads are gated by reports.sales and reports.finance; approvals by
 * reports.approve, so reading the finance screens never carries the right to change anything,
 * which every existing role template already grants where it fits, so no stored role has to be
 * migrated for the layer to work. Company isolation comes from the token: every service call takes
 * user.companyId and every query filters on it.
 */
@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private service: AnalyticsService) {}

  @Get('catalog')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  catalog() {
    return this.service.catalog();
  }

  @Get('overview')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  overview(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.overview(user.companyId, query);
  }

  @Get('trends')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  trends(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.trends(user.companyId, query);
  }

  @Get('breakdown')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  breakdown(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.breakdown(user.companyId, query);
  }

  @Get('purchases')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  purchases(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.purchases(user.companyId, query);
  }

  @Get('inventory')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  inventory(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.inventory(user.companyId, query);
  }

  @Get('abc')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  abc(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.abc(user.companyId, query);
  }

  @Get('rfm')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  rfm(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.rfm(user.companyId, query);
  }

  @Get('margin')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  margin(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.margin(user.companyId, query);
  }

  @Get('collections')
  @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
  collections(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.collections(user.companyId, query);
  }

  @Get('anomalies')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  anomalies(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.anomalies(user.companyId, query);
  }

  @Get('forecast/demand')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  demand(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.demand(user.companyId, query);
  }

  @Get('forecast/sales')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  salesForecast(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.salesForecast(user.companyId, query);
  }

  @Get('forecast/cashflow')
  @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
  cashflow(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.cashflow(user.companyId, query);
  }

  @Get('forecast/late-payment')
  @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
  latePayment(@CurrentUser() user: AuthUser) {
    return this.service.latePayment(user.companyId);
  }

  @Get('quality')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  quality(@CurrentUser() user: AuthUser) {
    return this.service.quality(user.companyId);
  }

  /** Approving a proposed fix is a data change: it needs the approval permission and is audited. */
  @Post('quality/apply')
  @RequirePermissions(PERMISSIONS.REPORTS_APPROVE)
  apply(@CurrentUser() user: AuthUser, @Body() dto: ApplyFixesDto) {
    return this.service.applyFixes(user, dto.proposalIds);
  }

  /** Refusing a proposal changes no data: it records the decision so the same fix is not offered again. */
  @Post('quality/reject')
  @RequirePermissions(PERMISSIONS.REPORTS_APPROVE)
  reject(@CurrentUser() user: AuthUser, @Body() dto: RejectFixesDto) {
    return this.service.rejectFixes(user, dto.proposalIds, dto.reason);
  }

  @Get('export/:report')
  @RequirePermissions(PERMISSIONS.REPORTS_SALES)
  async export(@CurrentUser() user: AuthUser, @Param('report') report: string, @Query() query: any, @Res() res: Response) {
    const format = query.format === 'xls' ? 'xls' : 'csv';
    const file = await this.service.exportReport(user.companyId, report, format, query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.body);
  }
}
