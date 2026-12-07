import { IsEmail, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';

export class CreateWorkspaceInviteDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  roleId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  expiresInDays?: number;
}

export class AcceptWorkspaceInviteDto {
  @IsString()
  @MinLength(32)
  token!: string;
}

export type WorkspaceInviteActor = {
  userId: string;
  workspaceId: string;
  workspaceRole: string;
};
