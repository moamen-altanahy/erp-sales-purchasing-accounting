import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUser {
     id: string;

     email: string;
     fullName: string;
     companyId: string;
     isSuperAdmin: boolean;

     permissions: string[];
}

export const CurrentUser = createParamDecorator(

     (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();

          return data ? req.user?.[data] : req.user;
     },
);
