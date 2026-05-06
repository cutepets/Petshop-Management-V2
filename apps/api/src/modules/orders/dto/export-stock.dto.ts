import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ExportStockDto {
  @ApiPropertyOptional({ description: 'Ghi chú khi xuất kho' })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({ description: 'Xac nhan tu dong cap nhat grooming/hotel da tra khi xuat kho' })
  @IsOptional()
  @IsBoolean()
  confirmServiceReturn?: boolean;
}
