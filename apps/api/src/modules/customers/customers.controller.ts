import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { CustomersService } from './customers.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

import { PaginationDto } from '../../common/dto/pagination.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('customers')
@ApiBearerAuth()

@Controller('customers')
export class CustomersController {

    constructor(private service: CustomersService) {}

    @Get() @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
    list(@CurrentUser() u: AuthUser, @Query() p: PaginationDto) {

        return this.service.findAll(u.companyId, p);
    }

    @Get(':id') @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)

    one(@CurrentUser() u: AuthUser, @Param('id') id: string) {
        return this.service.findOne(u.companyId, id);
    }

    @Post() @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)

    create(@CurrentUser() u: AuthUser, @Body() dto: CreateCustomerDto) {
        return this.service.create(u.companyId, dto);

    }

    @Patch(':id') @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
    update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto:

UpdateCustomerDto) {
        return this.service.update(u.companyId, id, dto);

    }

    @Delete(':id') @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
    remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
        return this.service.remove(u.companyId, id);

     }
}
