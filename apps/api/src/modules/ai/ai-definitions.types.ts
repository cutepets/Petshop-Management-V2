import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';

export class CreateAiDefinitionDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  key?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50000)
  systemPrompt!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  provider!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  model?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  allowedToolNames?: string[];

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(200000)
  maxInputChars?: number;

  @IsOptional()
  @IsInt()
  @Min(128)
  @Max(200000)
  maxOutputTokens?: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(120000)
  timeoutMs?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  requestsPerMinute?: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(10000000)
  dailyTokenLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  maxToolCalls?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  maxConversationMessages?: number;
}

export class UpdateAiDefinitionDto extends PartialType(CreateAiDefinitionDto) {}

export class AttachAiCredentialDto {
  @IsString()
  @MinLength(1)
  credentialId!: string;
}

export type AiDefinitionActor = {
  userId: string;
  workspaceId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
};
