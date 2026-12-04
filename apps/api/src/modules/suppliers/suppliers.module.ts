import { Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, ILike, Repository } from 'typeorm';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { Supplier } from './supplier.entity';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CoreService } from '../core/core.service';

export class CreateSupplierDto {
  @IsOptional() @IsString() code?: string;
  @IsString() @MinLength(1) name: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() taxNumber?: string;
}
export class UpdateSupplierDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() taxNumber?: string;
  @IsOptional() isActive?: boolean;
}

@Injectable()
export class SuppliersService {
  constructor(@InjectRepository(Supplier) private repo: Repository<Supplier>, private ds: DataSource, private core: CoreService) {}

  async findAll(companyId: string, p: PaginationDto) {
    const where: any = { companyId };
    if (p.q) where.name = ILike(`%${p.q}%`);
    const [items, total] = await this.repo.findAndCount({ where, order: { name: 'ASC' }, skip: (p.page - 1) * p.limit, take: p.limit });
    return { items, total, page: p.page, limit: p.limit };
  }
  async findOne(companyId: string, id: string) {
    const s = await this.repo.findOneBy({ id, companyId });
    if (!s) throw new NotFoundException('المورد غير موجود');
    return s;
  }
  create(user: AuthUser, dto: CreateSupplierDto) {
    return this.ds.transaction(async (m) => {
      const code = dto.code || (await this.core.nextCode(m, user.companyId, 'SUP'));
      const s = await m.save(m.create(Supplier, { ...dto, code, companyId: user.companyId }));
      await this.core.log(m, user, 'supplier.create', 'supplier', s.id, `إضافة مورد ${s.name}`);
      return s;
    });
  }
  async update(companyId: string, id: string, dto: UpdateSupplierDto) {
    const s = await this.findOne(companyId, id);
    Object.assign(s, dto);
    return this.repo.save(s);
  }
  async remove(companyId: string, id: string) {
    const s = await this.findOne(companyId, id);
    s.isActive = false;
    await this.repo.save(s);
    return { deactivated: true };
  }
}

@ApiTags('suppliers')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private service: SuppliersService) {}
  @Get() @RequirePermissions(PERMISSIONS.SUPPLIERS_READ)
  list(@CurrentUser() u: AuthUser, @Query() p: PaginationDto) { return this.service.findAll(u.companyId, p); }
  @Get(':id') @RequirePermissions(PERMISSIONS.SUPPLIERS_READ)
  one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.service.findOne(u.companyId, id); }
  @Post() @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSupplierDto) { return this.service.create(u, dto); }
  @Patch(':id') @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateSupplierDto) { return this.service.update(u.companyId, id, dto); }
  @Delete(':id') @RequirePermissions(PERMISSIONS.SUPPLIERS_WRITE)
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.service.remove(u.companyId, id); }
}

@Module({
  imports: [TypeOrmModule.forFeature([Supplier])],
  providers: [SuppliersService],
  controllers: [SuppliersController],
  exports: [TypeOrmModule, SuppliersService],
})
export class SuppliersModule {}
