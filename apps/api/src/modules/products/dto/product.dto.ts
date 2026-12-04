import { IsString, IsOptional, IsNumber, Min, IsBoolean } from 'class-validator';

export class CreateProductDto {
    @IsOptional() @IsString() sku?: string;

    @IsString() name: string;
    @IsOptional() @IsString() category?: string;
    @IsOptional() @IsString() unit?: string;

    @IsNumber() @Min(0) price: number;
    @IsOptional() @IsNumber() @Min(0) cost?: number;
    @IsOptional() @IsNumber() @Min(0) stockQty?: number;
    @IsOptional() @IsNumber() @Min(0) reorderLevel?: number;
    @IsOptional() @IsNumber() @Min(0) taxRate?: number;
}

export class UpdateProductDto extends CreateProductDto {

    @IsOptional() @IsString() name: string;
    @IsOptional() @IsNumber() price: number;

    @IsOptional() @IsBoolean() isActive?: boolean;
}
