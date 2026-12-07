import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAiAssignmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  accountId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  definitionId!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateAiAssignmentDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class ReorderAiAssignmentsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  accountId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  orderedAssignmentIds!: string[];
}

export type AiAssignmentActor = {
  userId: string;
  workspaceId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
};
