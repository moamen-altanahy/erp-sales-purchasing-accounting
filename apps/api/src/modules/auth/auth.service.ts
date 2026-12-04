import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';

import * as bcrypt from 'bcryptjs';
import { User } from '../users/user.entity';
import { LoginDto, ChangePasswordDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
    constructor(

        @InjectRepository(User) private users: Repository<User>,
        private jwt: JwtService,

    ) {}

    async login(dto: LoginDto) {
        const user = await this.users.findOne({

             where: { email: dto.email.toLowerCase().trim() },
             relations: ['role', 'company'],
        });
        if (!user) throw new UnauthorizedException('بيانات الدخول غير صحيحة');

        if (!user.isActive) throw new UnauthorizedException('الحساب موقوف');

        const ok = await bcrypt.compare(dto.password, user.passwordHash);

        if (!ok) throw new UnauthorizedException('بيانات الدخول غير صحيحة');

        user.lastLoginAt = new Date();
        await this.users.save(user);

        return {

             accessToken: this.jwt.sign({ sub: user.id, email: user.email }),
             user: this.publicUser(user),

        };
    }

    async me(userId: string) {
        const user = await this.users.findOne({ where: { id: userId }, relations: ['role',
'company'] });
        if (!user) throw new UnauthorizedException();

        return this.publicUser(user);
    }

    async changePassword(userId: string, dto: ChangePasswordDto) {

        const user = await this.users.findOneBy({ id: userId });
        const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash);

        if (!ok) throw new BadRequestException('كلمة المرور الحالية غير صحيحة');
        user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
        await this.users.save(user);
        return { changed: true };

    }

    private publicUser(user: User) {
        return {

             id: user.id,
             email: user.email,

             fullName: user.fullName,
             companyId: user.companyId,
             companyName: user.company?.name,
             isSuperAdmin: user.isSuperAdmin,
             roleName: user.role?.name,

             permissions: user.role?.permissions || [],
        };

    }
}
