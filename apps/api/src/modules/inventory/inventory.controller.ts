import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';
import { IsNumber, IsOptional, IsString, IsUUID } from 'class-validator';

export class AdjustStockDto {
  @IsUUID() productId: string;
  @IsNumber() quantity: number;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() date?: string;
}

@ApiTags('inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private service: InventoryService) {}

  @Get('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  movements(@CurrentUser() u: AuthUser, @Query() q: any) {
    return this.service.list(u.companyId, q);
  }

  @Get('valuation')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  valuation(@CurrentUser() u: AuthUser) {
    return this.service.valuation(u.companyId);
  }

  @Post('adjust')
  @RequirePermissions(PERMISSIONS.PRODUCTS_WRITE)
  adjust(@CurrentUser() u: AuthUser, @Body() dto: AdjustStockDto) {
    return this.service.adjust(u as any, dto);
  }
}
