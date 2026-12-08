import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException } from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from './user.entity';
import { Role } from './role.entity';

import { CreateUserDto, UpdateUserDto, CreateRoleDto, UpdateRoleDto } from './dto/user.dto';
import { ROLE_TEMPLATES, ALL_PERMISSIONS } from '../../common/constants/permissions';

@Injectable()

export class UsersService {
    constructor(
        @InjectRepository(User) private users: Repository<User>,
        @InjectRepository(Role) private roles: Repository<Role>,

    ) {}

    async findAll(companyId: string) {
        const list = await this.users.find({

            where: { companyId },
            relations: ['role'],

            order: { createdAt: 'DESC' },
        });
        return list.map((u) => ({
            id: u.id, email: u.email, fullName: u.fullName, phone: u.phone,
            roleId: u.roleId, roleName: u.role?.name, isActive: u.isActive,

            isSuperAdmin: u.isSuperAdmin, lastLoginAt: u.lastLoginAt,
        }));

    }

    private async assertRoleInCompany(roleId: string | undefined, companyId: string) {
        if (!roleId) return null;
        const role = await this.roles.findOneBy({ id: roleId });
        // a role from another company (or the global Super Admin role) can never be assigned here
        if (!role || role.companyId !== companyId) throw new BadRequestException('الدور غير صالح لهذه الشركة');
        return role;
    }

    /**
     * Assigning a role hands out every permission that role carries, so the granter must already
     * hold them all. Without this, a narrow custom role with users.write could be used to award
     * the company-manager role (or any wider role) to someone, including the granter.
     */
    private assertRoleGrantable(
        actor: { isSuperAdmin: boolean; permissions: string[] },
        role: { name: string; permissions: string[] } | null,
    ) {
        if (!role) return;
        if (actor.isSuperAdmin) return;
        const held = actor.permissions || [];
        const over = (role.permissions || []).filter((p) => !held.includes(p));
        if (over.length) {
            throw new ForbiddenException(
                `لا يمكنك منح دور "${role.name}" لأنه يحتوي صلاحيات لا تملكها: ${over.join(', ')}`,
            );
        }
    }

    async create(actor: { companyId: string; isSuperAdmin: boolean; permissions: string[] }, dto: CreateUserDto) {
        let companyId = actor.companyId;
        if (dto.companyId && dto.companyId !== actor.companyId) {
            if (!actor.isSuperAdmin) throw new ForbiddenException('لا يمكن إنشاء مستخدم في شركة أخرى');
            companyId = dto.companyId;
        }
        const role = await this.assertRoleInCompany(dto.roleId, companyId);
        this.assertRoleGrantable(actor, role);
        const exists = await this.users.findOneBy({ email: dto.email.toLowerCase().trim() });
        if (exists) throw new ConflictException('البريد مستخدم بالفعل');
        const user = this.users.create({
            companyId,
            email: dto.email.toLowerCase().trim(),
            fullName: dto.fullName,
            phone: dto.phone,
            roleId: dto.roleId,
            passwordHash: await bcrypt.hash(dto.password, 10),
        });
        const saved = await this.users.save(user);
        delete (saved as any).passwordHash;
        return saved;
    }

    async update(actor: { companyId: string; isSuperAdmin: boolean; permissions: string[] }, id: string, dto: UpdateUserDto) {
        const companyId = actor.companyId;
        const user = await this.users.findOneBy({ id, companyId });
        if (!user) throw new NotFoundException('المستخدم غير موجود');
        if (user.isSuperAdmin && !actor.isSuperAdmin) throw new ForbiddenException('لا يمكن تعديل مدير النظام');
        if (dto.roleId !== undefined) {
            const role = await this.assertRoleInCompany(dto.roleId, user.companyId);
            this.assertRoleGrantable(actor, role);
            user.roleId = dto.roleId;
        }
        if (dto.password) user.passwordHash = await bcrypt.hash(dto.password, 10);
        if (dto.fullName !== undefined) user.fullName = dto.fullName;
        if (dto.phone !== undefined) user.phone = dto.phone;
        if (dto.isActive !== undefined) user.isActive = dto.isActive;
        const saved = await this.users.save(user);
        delete (saved as any).passwordHash;
        return saved;
    }

    async remove(companyId: string, id: string, currentUserId: string) {

        if (id === currentUserId) throw new ForbiddenException('لا يمكنك حذف حسابك');
        const user = await this.users.findOneBy({ id, companyId });
        if (!user) throw new NotFoundException('المستخدم غير موجود');
        user.isActive = false;

        await this.users.save(user);
        return { deactivated: true };

    }

    // ----------  الأدوار----------
    findRoles(companyId: string) {
        // only this company's roles; the global Super Admin role is never offered
        return this.roles.find({ where: { companyId }, order: { name: 'ASC' } });
    }

    private checkPerms(actor: { isSuperAdmin: boolean; permissions: string[] }, perms: string[]) {
        const bad = perms.filter((p) => !ALL_PERMISSIONS.includes(p));
        if (bad.length) throw new BadRequestException('صلاحيات غير معروفة: ' + bad.join(', '));
        if (!actor.isSuperAdmin) {
            const over = perms.filter((p) => !actor.permissions.includes(p));
            if (over.length) throw new ForbiddenException('لا يمكنك منح صلاحيات لا تملكها');
        }
    }

    createRole(actor: { companyId: string; isSuperAdmin: boolean; permissions: string[] }, dto: CreateRoleDto) {
        this.checkPerms(actor, dto.permissions);
        return this.roles.save(this.roles.create({ ...dto, companyId: actor.companyId }));
    }

    async updateRole(actor: { companyId: string; isSuperAdmin: boolean; permissions: string[] }, id: string, dto: UpdateRoleDto) {
        if (dto.permissions) this.checkPerms(actor, dto.permissions);
        const role = await this.roles.findOneBy({ id, companyId: actor.companyId });
        if (!role) throw new NotFoundException('الدور غير موجود');
        if (role.isSystem) throw new ForbiddenException('لا يمكن تعديل دور النظام');
        Object.assign(role, dto);

        return this.roles.save(role);

    }

    async seedRoles(companyId: string) {
        const created: Role[] = [];
        for (const [name, permissions] of Object.entries(ROLE_TEMPLATES)) {
            const exists = await this.roles.findOneBy({ companyId, name });
            if (!exists) {
                created.push(await this.roles.save(this.roles.create({ companyId, name, permissions,

isSystem: name === 'مدير الشركة' })));
            }

        }
        return created;

    }
}
