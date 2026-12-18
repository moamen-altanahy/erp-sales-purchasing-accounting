import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AuthService } from './auth.service';
import { LoginDto, ChangePasswordDto } from './dto/auth.dto';

import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')

export class AuthController {
    constructor(private service: AuthService) {}

    @Public()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post('login')
    login(@Body() dto: LoginDto) {
        return this.service.login(dto);
    }

    @Get('me')

    me(@CurrentUser() user: AuthUser) {
        return this.service.me(user.id);

    }

    @Post('change-password')

    changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
        return this.service.changePassword(user.id, dto);
    }
}
