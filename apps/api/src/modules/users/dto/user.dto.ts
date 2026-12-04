import { IsEmail, IsString, MinLength, IsOptional, IsUUID, IsBoolean, IsArray } from 'class-validator';

export class CreateUserDto {

    @IsEmail() email: string;
    @IsString() @MinLength(6) password: string;
    @IsString() fullName: string;

    @IsOptional() @IsString() phone?: string;
    @IsOptional() @IsUUID() roleId?: string;

    @IsOptional() @IsUUID() companyId?: string;
}

export class UpdateUserDto {

    @IsOptional() @IsString() fullName?: string;
    @IsOptional() @IsString() phone?: string;

    @IsOptional() @IsUUID() roleId?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;

    @IsOptional() @IsString() @MinLength(6) password?: string;
}

export class CreateRoleDto {

    @IsString() name: string;
    @IsArray() permissions: string[];
}

export class UpdateRoleDto {

    @IsOptional() @IsString() name?: string;
    @IsOptional() @IsArray() permissions?: string[];
}
