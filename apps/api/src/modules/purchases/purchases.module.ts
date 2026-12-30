import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { PurchaseInvoice, PurchaseItem, SupplierPayment } from './purchase.entities';
import { PurchasesService } from './purchases.service';
import { AccountingModule } from '../accounting/accounting.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';

class PurchaseItemDto {
  @IsUUID() productId: string;
  @IsNumber() @Min(0.001) quantity: number;
  @IsNumber() @Min(0) unitCost: number;
  @IsOptional() @IsNumber() @Min(0) taxRate?: number;
  @IsOptional() @IsString() description?: string;
}
class CreatePurchaseDto {
  @IsUUID() supplierId: string;
  @IsDateString() date: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() supplierRef?: string;
  @IsOptional() @IsString() notes?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseItemDto) items: PurchaseItemDto[];
}
class SupplierPaymentDto {
  @IsUUID() purchaseId: string;
  @IsNumber() @Min(0.01) amount: number;
  @IsDateString() date: string;
  @IsIn(['cash', 'bank', 'card', 'cheque']) paymentMethod: string;
  @IsOptional() @IsString() reference?: string;
}

@ApiTags('purchases')
@ApiBearerAuth()
@Controller('purchases')
export class PurchasesController {
  constructor(private s: PurchasesService) {}
  @Get() @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  list(@CurrentUser() u: AuthUser, @Query('status') status?: string) { return this.s.list(u.companyId, status); }
  @Get('payments') @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  payments(@CurrentUser() u: AuthUser) { return this.s.listPayments(u.companyId); }
  @Get(':id') @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.findOne(u.companyId, id); }
  @Post() @RequirePermissions(PERMISSIONS.PURCHASES_WRITE)
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePurchaseDto) { return this.s.create(u, dto); }
  @Post('payments') @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  pay(@CurrentUser() u: AuthUser, @Body() dto: SupplierPaymentDto) { return this.s.pay(u, dto); }
  @Post('payments/:id/cancel') @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  cancelPay(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.cancelPayment(u, id); }
  @Post(':id/post') @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  post(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.post(u, id); }
  @Post(':id/cancel') @RequirePermissions(PERMISSIONS.PURCHASES_POST)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.cancel(u, id); }
}

@Module({
  imports: [TypeOrmModule.forFeature([PurchaseInvoice, PurchaseItem, SupplierPayment]), AccountingModule, InventoryModule, SuppliersModule],
  providers: [PurchasesService],
  controllers: [PurchasesController],
  exports: [PurchasesService, TypeOrmModule],
})
export class PurchasesModule {}
