import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ExportStockDto {
  @ApiPropertyOptional({ description: 'Ghi chú khi xuất kho' })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({
    description: 'Xác nhận tự động cập nhật grooming/hotel đã trả khi xuất kho',
  })
  @IsOptional()
  @IsBoolean()
  confirmServiceReturn?: boolean;
}
