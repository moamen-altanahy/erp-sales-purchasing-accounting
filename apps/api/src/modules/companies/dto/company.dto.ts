import { IsString, IsOptional, IsBoolean, IsNumber, Min, Max, IsEmail } from 'class-validator';

export class CreateCompanyDto {

    @IsString() name: string;
    @IsOptional() @IsString() legalName?: string;
    @IsOptional() @IsString() taxNumber?: string;
    @IsOptional() @IsString() phone?: string;
    @IsOptional() @IsEmail() email?: string;

    @IsOptional() @IsString() address?: string;
    @IsOptional() @IsString() currency?: string;

    @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
    @IsOptional() @IsString() fiscalYearStart?: string;

}

export class UpdateCompanyDto extends CreateCompanyDto {
    @IsOptional() @IsString() name: string;

    @IsOptional() @IsBoolean() isActive?: boolean;
}
