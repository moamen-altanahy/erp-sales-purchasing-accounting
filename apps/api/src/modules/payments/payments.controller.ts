import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/payment.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')

export class PaymentsController {
    constructor(private service: PaymentsService) {}

    @Get()

    @RequirePermissions(PERMISSIONS.PAYMENTS_READ)
    list(
        @CurrentUser() user: AuthUser,
        @Query('invoiceId') invoiceId?: string,
    ) {
        return this.service.list(user.companyId, invoiceId);

    }

    @Post()
    @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
    create(@CurrentUser() user: AuthUser, @Body() dto: CreatePaymentDto) {

        return this.service.create(user, dto);
    }

    @Post(':id/cancel')

    @RequirePermissions(PERMISSIONS.PAYMENTS_WRITE)
    cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.service.cancel(user, id);
    }

}
