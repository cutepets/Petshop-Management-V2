import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateVaccinationDto {
  @IsString()
  @IsNotEmpty()
  vaccineName!: string;

  @IsDateString()
  @IsNotEmpty()
  date!: string;

  @IsDateString()
  @IsOptional()
  nextDueDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
