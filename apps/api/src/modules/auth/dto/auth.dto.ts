import { IsEmail, IsString, MinLength, IsOptional, IsUUID } from 'class-validator';

export class LoginDto {

    @IsEmail() email: string;
    @IsString() @MinLength(6) password: string;
}

export class SwitchCompanyDto {
    @IsUUID() companyId: string;
}

export class ChangePasswordDto {

    @IsString() currentPassword: string;
    @IsString() @MinLength(6) newPassword: string;
}
