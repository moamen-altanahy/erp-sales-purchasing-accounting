import { ForbiddenException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { CompaniesService } from './companies.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/company.dto';

import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('companies')

@ApiBearerAuth()
@Controller('companies')

export class CompaniesController {
    constructor(private service: CompaniesService) {}

    private ownOnly(user: AuthUser, id: string) {
        if (!user.isSuperAdmin && id !== user.companyId) throw new ForbiddenException('غير مصرح بالوصول لشركة أخرى');
    }

    @Get()
    @RequirePermissions(PERMISSIONS.COMPANIES_READ)
    findAll(@Query('q') q: string, @CurrentUser() user: AuthUser) {

        if (user.isSuperAdmin) return this.service.findAll(q);
        return this.service.findOne(user.companyId).then((c) => [c]);

    }

    @Get('current')
    current(@CurrentUser() user: AuthUser) {
        return this.service.findOne(user.companyId);

    }

    @Get(':id')
    @RequirePermissions(PERMISSIONS.COMPANIES_READ)

    findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        this.ownOnly(user, id);
        return this.service.findOne(id);

    }

    @Post()
    @RequirePermissions(PERMISSIONS.COMPANIES_WRITE)
    create(@Body() dto: CreateCompanyDto, @CurrentUser() user: AuthUser) {
        if (!user.isSuperAdmin) throw new ForbiddenException('إنشاء الشركات لمدير النظام فقط');
        return this.service.create(dto);

    }

    @Patch(':id')

    @RequirePermissions(PERMISSIONS.COMPANIES_WRITE)
    update(@Param('id') id: string, @Body() dto: UpdateCompanyDto, @CurrentUser() user: AuthUser) {
         this.ownOnly(user, id);

         return this.service.update(id, dto);
     }

     @Patch(':id/toggle')
     @RequirePermissions(PERMISSIONS.COMPANIES_WRITE)
     toggle(@Param('id') id: string, @CurrentUser() user: AuthUser) {
         if (!user.isSuperAdmin) throw new ForbiddenException('تعطيل الشركات لمدير النظام فقط');

         return this.service.toggle(id);
     }

}
