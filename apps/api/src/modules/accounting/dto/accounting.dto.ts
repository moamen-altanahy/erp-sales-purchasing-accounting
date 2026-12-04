import { IsString, IsOptional, IsArray, ValidateNested, IsNumber, Min, IsIn, IsUUID,
IsDateString } from 'class-validator';

import { Type } from 'class-transformer';

export class CreateAccountDto {
    @IsString() code: string;
    @IsString() name: string;

    @IsIn(['asset', 'liability', 'equity', 'revenue', 'expense']) type: string;
    @IsOptional() @IsUUID() parentId?: string;

    @IsOptional() isGroup?: boolean;
}

export class JournalLineDto {

    @IsUUID() accountId: string;
    @IsNumber() @Min(0) debit: number;

    @IsNumber() @Min(0) credit: number;
    @IsOptional() @IsString() description?: string;
}

export class CreateEntryDto {
    @IsDateString() date: string;

    @IsOptional() @IsString() description?: string;
    @IsArray() @ValidateNested({ each: true }) @Type(() => JournalLineDto)
    lines: JournalLineDto[];

}

export class EntryQueryDto {
    @IsOptional() @IsDateString() from?: string;

    @IsOptional() @IsDateString() to?: string;
    @IsOptional() @IsString() status?: string;

}
