import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { ReportsService } from './reports.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {

    constructor(private service: ReportsService) {}

    @Get('dashboard')
    @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
    dashboard(@CurrentUser() user: AuthUser) {
        return this.service.dashboard(user.companyId);

    }

    @Get('sales-summary')
    @RequirePermissions(PERMISSIONS.REPORTS_SALES)

    salesSummary(
        @CurrentUser() user: AuthUser,
        @Query('from') from: string,
        @Query('to') to: string,
    ) {

        return this.service.salesSummary(user.companyId, from, to);
    }

    @Get('sales-by-product')

    @RequirePermissions(PERMISSIONS.REPORTS_SALES)
    salesByProduct(
        @CurrentUser() user: AuthUser,
        @Query('from') from: string,
        @Query('to') to: string,
    ) {

        return this.service.salesByProduct(user.companyId, from, to);
    }

    @Get('sales-by-customer')
    @RequirePermissions(PERMISSIONS.REPORTS_SALES)

     salesByCustomer(
         @CurrentUser() user: AuthUser,
         @Query('from') from: string,
         @Query('to') to: string,
     ) {
         return this.service.salesByCustomer(user.companyId, from, to);

     }

     @Get('profit-loss')
     @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)

     profitLoss(
         @CurrentUser() user: AuthUser,
         @Query('from') from: string,
         @Query('to') to: string,

     ) {
         return this.service.profitAndLoss(user.companyId, from, to);
     }

     @Get('customer-aging')

     @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
     customerAging(@CurrentUser() user: AuthUser) {
         return this.service.customerAging(user.companyId);
     }
}
