import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export const AI_CREDENTIAL_SCOPES = ['USER', 'SYSTEM', 'WORKSPACE'] as const;
export type AiCredentialScope = (typeof AI_CREDENTIAL_SCOPES)[number];
export const AI_AUTH_METHODS = ['API_KEY', 'ACCOUNT_LOGIN'] as const;
export type AiCredentialAuthMethod = (typeof AI_AUTH_METHODS)[number];

export class CreateAiProviderCredentialDto {
  @IsString()
  @MinLength(1)
  provider!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  apiKey?: string;

  @IsOptional()
  @IsIn(AI_AUTH_METHODS)
  authMethod?: AiCredentialAuthMethod;

  @IsOptional()
  @IsString()
  accountEmail?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  baseUrl?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200000)
  tokenLimit?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(AI_CREDENTIAL_SCOPES)
  scope?: AiCredentialScope;
}

export class UpdateAiProviderCredentialDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  provider?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  apiKey?: string;

  @IsOptional()
  @IsIn(AI_AUTH_METHODS)
  authMethod?: AiCredentialAuthMethod;

  @IsOptional()
  @IsString()
  accountEmail?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  baseUrl?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200000)
  tokenLimit?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(AI_CREDENTIAL_SCOPES)
  scope?: AiCredentialScope;
}

export class ReorderAiProviderCredentialsDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  orderedCredentialIds!: string[];
}

export type AiCredentialUser = {
  userId: string;
  workspaceId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
  role?: string;
  permissions?: string[];
};

export type AiCredentialResolution = {
  credentialId: string;
  definitionId: string;
  provider: string;
  scope: AiCredentialScope;
  workspaceId: string | null;
  credentials: import('@petshop/shared').AiProviderCredentials;
};
