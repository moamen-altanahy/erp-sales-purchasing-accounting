import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from
'@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PERMS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
    constructor(private reflector: Reflector) {}

    canActivate(ctx: ExecutionContext): boolean {
        const required = this.reflector.getAllAndOverride<string[]>(PERMS_KEY, [
            ctx.getHandler(),

            ctx.getClass(),
        ]);

        if (!required || required.length === 0) return true;

        const req = ctx.switchToHttp().getRequest();
        const user = req.user;

        if (!user) throw new ForbiddenException('غير مصرح');
        if (user.isSuperAdmin) return true;

        const ok = required.some((p) => user.permissions?.includes(p));
        if (!ok) throw new ForbiddenException(`صالحية مطلوبة: ${required.join(' أو ')}`);

        return true;
    }
}
