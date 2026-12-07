import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class WorkspaceDeletionRequestDto {
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(2)
  confirmation?: string;
}

export type WorkspaceLifecycleActor = {
  userId: string;
  workspaceId: string;
  workspaceRole: string;
};
