import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto, CreateRoleDto, UpdateRoleDto } from './dto/user.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS, ALL_PERMISSIONS } from '../../common/constants/permissions';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('users')

@ApiBearerAuth()
@Controller()

export class UsersController {
    constructor(private service: UsersService) {}

    @Get('users')

    @RequirePermissions(PERMISSIONS.USERS_READ)
    list(@CurrentUser() u: AuthUser) {

        return this.service.findAll(u.companyId);
    }

    @Post('users')

    @RequirePermissions(PERMISSIONS.USERS_WRITE)
    create(@CurrentUser() u: AuthUser, @Body() dto: CreateUserDto) {
        return this.service.create(u, dto);
    }

    @Patch('users/:id')
    @RequirePermissions(PERMISSIONS.USERS_WRITE)

    update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserDto) {
        return this.service.update(u, id, dto);

    }

    @Delete('users/:id')
    @RequirePermissions(PERMISSIONS.USERS_WRITE)

    remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
        return this.service.remove(u.companyId, id, u.id);

    }

    @Get('permissions')

    @RequirePermissions(PERMISSIONS.ROLES_READ)
    permissions() {

         return ALL_PERMISSIONS;
     }

     @Get('roles')

     @RequirePermissions(PERMISSIONS.ROLES_READ)
     roles(@CurrentUser() u: AuthUser) {

         return this.service.findRoles(u.companyId);
     }

     @Post('roles')
     @RequirePermissions(PERMISSIONS.ROLES_WRITE)
     createRole(@CurrentUser() u: AuthUser, @Body() dto: CreateRoleDto) {
         return this.service.createRole(u, dto);
     }

     @Patch('roles/:id')

     @RequirePermissions(PERMISSIONS.ROLES_WRITE)
     updateRole(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto:
UpdateRoleDto) {

         return this.service.updateRole(u, id, dto);
     }
}
