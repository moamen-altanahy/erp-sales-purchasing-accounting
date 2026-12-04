import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountingService } from './accounting.service';
import { CreateAccountDto, CreateEntryDto, EntryQueryDto } from './dto/accounting.dto';

import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

@ApiTags('accounting')

@ApiBearerAuth()
@Controller('accounting')

export class AccountingController {
    constructor(private service: AccountingService) {}

    @Get('accounts')

    @RequirePermissions(PERMISSIONS.ACCOUNTS_READ)
    accounts(@CurrentUser() user: AuthUser) {

        return this.service.listAccounts(user.companyId);
    }

    @Post('accounts')
    @RequirePermissions(PERMISSIONS.ACCOUNTS_WRITE)
    createAccount(@CurrentUser() user: AuthUser, @Body() dto: CreateAccountDto) {
        return this.service.createAccount(user.companyId, dto);

    }

    @Get('entries')
    @RequirePermissions(PERMISSIONS.ENTRIES_READ)

    entries(@CurrentUser() user: AuthUser, @Query() query: EntryQueryDto) {
        return this.service.listEntries(user.companyId, query);

    }

    @Post('entries')
    @RequirePermissions(PERMISSIONS.ENTRIES_WRITE)

    createEntry(@CurrentUser() user: AuthUser, @Body() dto: CreateEntryDto) {
        return this.service.createEntry(user.companyId, user.id, dto);

    }

    @Post('entries/:id/post')
    @RequirePermissions(PERMISSIONS.ENTRIES_POST)
    postEntry(@CurrentUser() user: AuthUser, @Param('id') id: string) {

        return this.service.postEntry(user.companyId, id);
    }

    @Post('entries/:id/void')

    @RequirePermissions(PERMISSIONS.ENTRIES_POST)
    voidEntry(@CurrentUser() user: AuthUser, @Param('id') id: string) {

        return this.service.voidEntry(user.companyId, id, user.id);
    }

    @Get('trial-balance')

    @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
    trialBalance(

        @CurrentUser() user: AuthUser,
        @Query('from') from?: string,

        @Query('to') to?: string,
    ) {

        return this.service.trialBalanceSummary(user.companyId, from, to);
    }

    @Get('ledger/:accountId')
    @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)

    ledger(
        @CurrentUser() user: AuthUser,

        @Param('accountId') accountId: string,
        @Query('from') from?: string,

        @Query('to') to?: string,
    ) {
        return this.service.generalLedger(user.companyId, accountId, from, to);
    }


    @Get('balance-sheet')
    @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
    balanceSheet(@CurrentUser() user: AuthUser, @Query('asOf') asOf?: string) {
        return this.service.balanceSheet(user.companyId, asOf || new Date().toISOString().slice(0, 10));
    }

    @Get('cash-flow')
    @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
    cashFlow(@CurrentUser() user: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
        const today = new Date().toISOString().slice(0, 10);
        return this.service.cashFlow(user.companyId, from || today.slice(0, 8) + '01', to || today);
    }
}
