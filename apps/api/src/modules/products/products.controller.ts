import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { ProductsService } from './products.service';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';

import { PaginationDto } from '../../common/dto/pagination.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('products')
@ApiBearerAuth()

@Controller('products')
export class ProductsController {

    constructor(private service: ProductsService) {}

    @Get() @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
    list(@CurrentUser() u: AuthUser, @Query() p: PaginationDto) {

        return this.service.findAll(u.companyId, p);
    }

    @Get('low-stock') @RequirePermissions(PERMISSIONS.PRODUCTS_READ)

    low(@CurrentUser() u: AuthUser) {
        return this.service.lowStock(u.companyId);
    }

    @Get(':id') @RequirePermissions(PERMISSIONS.PRODUCTS_READ)

    one(@CurrentUser() u: AuthUser, @Param('id') id: string) {
        return this.service.findOne(u.companyId, id);

    }

    @Post() @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)
    create(@CurrentUser() u: AuthUser, @Body() dto: CreateProductDto) {

        return this.service.create(u, dto);
    }

    @Patch(':id') @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)

    update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateProductDto)
{
        return this.service.update(u, id, dto);
    }

     @Delete(':id') @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)
     remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {

         return this.service.remove(u.companyId, id);
     }

}
