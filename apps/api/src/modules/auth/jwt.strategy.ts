import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';

@Injectable()

export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
    constructor(

        cfg: ConfigService,
        @InjectRepository(User) private users: Repository<User>,
    ) {
        super({

             jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
             ignoreExpiration: false,

             secretOrKey: cfg.get('jwt.secret'),
             passReqToCallback: true,

        });
    }

    async validate(req: any, payload: any) {
        const user = await this.users.findOne({ where: { id: payload.sub }, relations: ['role']

});
        if (!user || !user.isActive) throw new UnauthorizedException('الحساب غير نشط');

        // السوبر أدمن يقدر يبدل الشركة عبر هيدر X-Company-Id

        const headerCompany = req.headers['x-company-id'];
        const companyId = user.isSuperAdmin && headerCompany ? String(headerCompany) :
user.companyId;

        return {
             id: user.id,

             email: user.email,
             fullName: user.fullName,

             companyId,
             isSuperAdmin: user.isSuperAdmin,
             permissions: user.role?.permissions || [],

        };

    }
}
