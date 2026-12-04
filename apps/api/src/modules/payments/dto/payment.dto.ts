import {
    IsDateString,

    IsIn,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Min,
} from 'class-validator';

export class CreatePaymentDto {
    @IsUUID()
    invoiceId: string;

    @IsDateString()
    date: string;

    @IsNumber()
    @Min(0.01)
    amount: number;

    @IsIn(['cash', 'bank', 'card', 'cheque'])
    paymentMethod: 'cash' | 'bank' | 'card' | 'cheque';

    @IsOptional()
    @IsString()
    reference?: string;

    @IsOptional()
    @IsString()
    notes?: string;
}
