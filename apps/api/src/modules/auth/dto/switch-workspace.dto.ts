import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SwitchWorkspaceDto {
  @ApiProperty({ description: 'Workspace id cần kích hoạt cho phiên đăng nhập' })
  @IsString()
  @IsNotEmpty()
  workspaceId!: string;
}
