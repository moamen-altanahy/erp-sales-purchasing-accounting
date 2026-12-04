import {
    Body,

    Controller,
    Delete,

    Get,
    Param,
    Patch,

    Post,
    Query,
    Res,

} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { InvoicesService } from './invoices.service';
import {

    CreateInvoiceDto,
    InvoiceQueryDto,

    UpdateInvoiceDto,
} from './dto/invoice.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';

import { PERMISSIONS } from '../../common/constants/permissions';
import { einvoicePayload } from './einvoice';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')

export class InvoicesController {
    constructor(private service: InvoicesService) {}

    @Get()

    @RequirePermissions(PERMISSIONS.INVOICES_READ)
    list(@CurrentUser() user: AuthUser, @Query() query: InvoiceQueryDto) {

        return this.service.findAll(user.companyId, query);
    }

    @Get(':id/e-invoice')
    @RequirePermissions(PERMISSIONS.INVOICES_READ)
    async einvoice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.service.einvoice(user.companyId, id);
    }

    @Get(':id/pdf')
    @RequirePermissions(PERMISSIONS.INVOICES_READ)
    async pdf(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: any) {
        const buffer = await this.service.renderPdf(user.companyId, id);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="invoice-${id}.pdf"`);
        res.setHeader('Content-Length', buffer.length);
        res.end(buffer);
    }

    @Get(':id')
    @RequirePermissions(PERMISSIONS.INVOICES_READ)
    one(@CurrentUser() user: AuthUser, @Param('id') id: string) {

        return this.service.findOne(user.companyId, id);
    }

    @Post()
    @RequirePermissions(PERMISSIONS.INVOICES_WRITE)

    create(@CurrentUser() user: AuthUser, @Body() dto: CreateInvoiceDto) {
        return this.service.create(user, dto);

    }

    @Patch(':id')
    @RequirePermissions(PERMISSIONS.INVOICES_WRITE)

    update(
        @CurrentUser() user: AuthUser,

        @Param('id') id: string,
        @Body() dto: UpdateInvoiceDto,

    ) {
        return this.service.update(user, id, dto);

    }

    @Post(':id/post')
    @RequirePermissions(PERMISSIONS.INVOICES_POST)

    post(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.service.post(user, id);
    }

    @Post(':id/cancel')

    @RequirePermissions(PERMISSIONS.INVOICES_POST)
    cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.service.cancel(user, id);
    }

    @Delete(':id')

    @RequirePermissions(PERMISSIONS.INVOICES_DELETE)
    remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {

        return this.service.remove(user, id);
    }

}
