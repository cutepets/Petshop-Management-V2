export type AiProviderId = 'openai' | 'gemini' | 'mock';

export type AiRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type AiMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface AiMessage {
  role: AiMessageRole;
  content: string;
  name?: string;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permission: string;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface AiToolInvocation {
  toolName: string;
  arguments: Record<string, unknown>;
  callId: string;
}

export interface AiRequest {
  model: string;
  messages: AiMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiToolCall {
  callId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiResponse {
  provider: AiProviderId | string;
  model: string;
  content: string;
  toolCalls: AiToolCall[];
  usage?: AiUsage;
  finishReason: 'stop' | 'tool_call' | 'length' | 'content_filter' | 'unknown';
  raw?: unknown;
}

export type AiStreamEvent =
  | { type: 'started'; runId?: string }
  | { type: 'delta'; content: string }
  | { type: 'completed'; result: unknown }
  | { type: 'error'; message: string };

export interface AiProvider {
  readonly id: AiProviderId | string;
  readonly displayName: string;
  invoke(request: AiRequest, credentials?: AiProviderCredentials): Promise<AiResponse>;
  validateConnection(credentials: AiProviderCredentials): Promise<void>;
}

export interface AiProviderCredentials {
  apiKey: string;
  authType?: 'API_KEY' | 'OAUTH_ACCESS_TOKEN';
  model?: string;
  baseUrl?: string;
}
