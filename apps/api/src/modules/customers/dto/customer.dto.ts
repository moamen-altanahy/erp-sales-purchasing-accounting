import { IsString, IsOptional, IsNumber, Min, IsBoolean, IsEmail } from 'class-validator';

export class CreateCustomerDto {
    @IsOptional() @IsString() code?: string;
    @IsString() name: string;
    @IsOptional() @IsString() phone?: string;
    @IsOptional() @IsEmail() email?: string;

    @IsOptional() @IsString() address?: string;
    @IsOptional() @IsString() taxNumber?: string;

    @IsOptional() @IsNumber() @Min(0) creditLimit?: number;
}

export class UpdateCustomerDto extends CreateCustomerDto {
    @IsOptional() @IsString() name: string;
    @IsOptional() @IsBoolean() isActive?: boolean;

}
