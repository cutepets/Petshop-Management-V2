import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateServicePrepaymentDto {
  @IsString()
  @IsNotEmpty()
  branchId!: string;

  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @IsString()
  @IsNotEmpty()
  petId!: string;

  @IsString()
  @IsIn(['HOTEL'])
  serviceType!: 'HOTEL';

  @IsNumber()
  @Min(1)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  paymentMethod!: string;

  @IsString()
  @IsOptional()
  paymentAccountId?: string;

  @IsString()
  @IsOptional()
  paymentAccountLabel?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class ApplyServicePrepaymentDto {
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @IsNumber()
  @Min(1)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @IsString()
  @IsNotEmpty()
  branchId!: string;

  @IsString()
  @IsNotEmpty()
  petId!: string;

  @IsString()
  @IsIn(['HOTEL'])
  serviceType!: 'HOTEL';

  @IsString()
  @IsOptional()
  hotelStayId?: string;
}

export class CancelServicePrepaymentDto {
  @IsString()
  @IsOptional()
  note?: string;
}
