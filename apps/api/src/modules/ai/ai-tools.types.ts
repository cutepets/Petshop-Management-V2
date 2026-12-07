import type { JwtPayload, AiToolDefinition } from '@petshop/shared';

export type AiActor = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'branchId' | 'authorizedBranchIds'
> & {
  workspaceId?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
};

export type AiToolContext = {
  actor: AiActor;
  requestId: string;
};

export type AiToolResult = {
  status: 'ok' | 'empty' | 'error';
  summary: string;
  findings: unknown[];
  evidence: Array<{ source: string; ref?: string; timestamp: string }>;
  recommendedActions: string[];
};

export type AiToolHandler = (
  input: Record<string, unknown>,
  context: AiToolContext,
) => Promise<AiToolResult>;

export type RegisteredAiTool = AiToolDefinition & { handler: AiToolHandler };
