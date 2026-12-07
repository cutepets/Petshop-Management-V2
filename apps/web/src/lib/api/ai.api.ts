import { API_URL, api } from '@/lib/api/transport';

export type AiCredential = {
  id: string;
  provider: string;
  scope: 'USER' | 'SYSTEM' | 'WORKSPACE';
  workspaceId: string | null;
  definitionId: string | null;
  model: string | null;
  baseUrl: string | null;
  tokenLimit: number;
  priority: number;
  enabled: boolean;
  authMethod: 'API_KEY' | 'ACCOUNT_LOGIN';
  accountEmail: string | null;
  authStatus:
    | 'CONFIGURED'
    | 'AUTHORIZING'
    | 'CONNECTED'
    | 'DISCONNECTED'
    | 'ERROR'
    | 'NOT_CONFIGURED';
  maskedApiKey: string | null;
  accountSubjectMasked?: string | null;
  oauthScopes?: string[];
  accessTokenExpiresAt?: string | null;
  authErrorCode?: string | null;
  lastValidatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AiProviderCapability = {
  provider: string;
  accountLoginSupported: boolean;
  configured: boolean;
  message: string;
};

export type AiDefinition = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  provider: string;
  model: string | null;
  enabled: boolean;
  source: 'SYSTEM' | 'CUSTOM';
  factoryVersion: number;
  currentRevision: number;
  maxInputChars: number;
  maxOutputTokens: number;
  timeoutMs: number;
  requestsPerMinute: number;
  dailyTokenLimit: number;
  maxToolCalls: number;
  maxConversationMessages: number;
  allowedToolNames: string[];
  permissions?: string[];
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AiAccount = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: string;
  branch: { id: string; name: string } | null;
};

export type AiAssignment = {
  id: string;
  accountUserId: string;
  definitionId: string;
  priority: number;
  enabled: boolean;
  accountUser: AiAccount;
  definition: Pick<
    AiDefinition,
    'id' | 'key' | 'name' | 'description' | 'provider' | 'model' | 'enabled' | 'source'
  >;
};

export type AiAvailableDefinition = Pick<
  AiDefinition,
  'id' | 'key' | 'name' | 'description' | 'provider' | 'model' | 'source'
> & {
  assignmentId: string;
  priority: number;
};

export type AiTool = {
  name: string;
  description: string;
  permission: string;
  riskLevel: 'low' | 'medium' | 'high';
  inputSchema: Record<string, unknown>;
};

export type AiToolResult = {
  status: 'ok' | 'empty' | 'error';
  summary: string;
  findings: unknown[];
  evidence: unknown[];
  recommendedActions: string[];
};

export type AiMessage = {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  name?: string;
};

export type AiChatResult = {
  runId: string;
  conversationId?: string;
  status: 'completed' | 'failed';
  response: {
    provider: string;
    model: string;
    content: string;
    toolCalls: unknown[];
    finishReason: string;
    usage?: { totalTokens: number };
  };
  toolResults: Array<{
    requestId: string;
    toolName: string;
    status: string;
    summary: string;
    findings: unknown[];
    evidence: unknown[];
  }>;
};

export type AiRun = {
  id: string;
  status: string;
  request: unknown;
  response?: AiChatResult;
  error?: string | null;
  createdAt: string;
  completedAt?: string | null;
};

export type AiCostMetrics = {
  runCount: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  currency: string;
};

export type AiConversation = {
  id: string;
  workspaceId: string;
  userId: string;
  title: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    sequence: number;
    role: AiMessage['role'];
    content: string;
    createdAt: string;
  }>;
};

export type DiagnosticFinding = {
  id: string;
  layer: 'frontend' | 'backend' | 'infra' | 'data';
  status: 'healthy' | 'degraded' | 'unavailable';
  title: string;
  detail: string;
  evidence: Array<{ source: string; ref?: string; timestamp: string }>;
  recommendedActions: string[];
};

export type DiagnosticsReport = {
  status: 'ok' | 'degraded' | 'error';
  summary: string;
  findings: DiagnosticFinding[];
  evidence: Array<{ source: string; ref?: string; timestamp: string }>;
  recommendedActions: string[];
  generatedAt: string;
};

const unwrap = <T>(value: { data?: T; [key: string]: unknown }) => (value.data ?? value) as T;

export const aiApi = {
  listCredentials: async () => unwrap<AiCredential[]>((await api.get('/ai/providers')).data),
  listProviderCapabilities: async () =>
    unwrap<AiProviderCapability[]>((await api.get('/ai/providers/capabilities')).data),
  createCredential: async (payload: {
    provider: string;
    authMethod?: AiCredential['authMethod'];
    apiKey?: string;
    accountEmail?: string;
    model?: string;
    baseUrl?: string;
    tokenLimit?: number;
    enabled?: boolean;
    scope?: AiCredential['scope'];
  }) => unwrap<AiCredential>((await api.post('/ai/providers', payload)).data),
  updateCredential: async (
    id: string,
    payload: {
      provider?: string;
      authMethod?: AiCredential['authMethod'];
      apiKey?: string;
      accountEmail?: string;
      model?: string;
      baseUrl?: string;
      tokenLimit?: number;
      enabled?: boolean;
      scope?: AiCredential['scope'];
    },
  ) => unwrap<AiCredential>((await api.patch(`/ai/providers/${id}`, payload)).data),
  deleteCredential: async (id: string) => api.delete(`/ai/providers/${id}`),
  testCredential: async (id: string) =>
    unwrap<{ success: boolean; code?: string; message?: string; credential?: AiCredential }>(
      (await api.post(`/ai/providers/${id}/test`)).data,
    ),
  startAccountLogin: async (id: string) =>
    unwrap<{
      status: string;
      provider: string;
      authMethod: 'ACCOUNT_LOGIN';
      message?: string;
      authorizationUrl?: string;
      expiresAt?: string;
    }>((await api.post(`/ai/providers/${id}/account-login/start`)).data),
  disconnectAccount: async (id: string) =>
    unwrap<AiCredential>((await api.post(`/ai/providers/${id}/account-login/disconnect`)).data),
  attachCredential: async (definitionId: string, credentialId: string) =>
    unwrap<AiCredential>(
      (await api.post(`/ai/definitions/${definitionId}/credential`, { credentialId })).data,
    ),
  detachCredential: async (definitionId: string) =>
    unwrap<AiCredential>((await api.delete(`/ai/definitions/${definitionId}/credential`)).data),
  detachCredentialFromAi: async (definitionId: string, credentialId: string) =>
    unwrap<AiCredential>(
      (await api.delete(`/ai/definitions/${definitionId}/credential/${credentialId}`)).data,
    ),
  reorderCredentials: async (orderedCredentialIds: string[]) =>
    unwrap<AiCredential[]>((await api.put('/ai/providers/reorder', { orderedCredentialIds })).data),
  listDefinitions: async () => unwrap<AiDefinition[]>((await api.get('/ai/definitions')).data),
  createDefinition: async (
    payload: Partial<AiDefinition> & Pick<AiDefinition, 'name' | 'systemPrompt'>,
  ) => unwrap<AiDefinition>((await api.post('/ai/definitions', payload)).data),
  updateDefinition: async (id: string, payload: Partial<AiDefinition>) =>
    unwrap<AiDefinition>((await api.patch(`/ai/definitions/${id}`, payload)).data),
  deleteDefinition: async (id: string) => api.delete(`/ai/definitions/${id}`),
  restoreDefinition: async (id: string) =>
    unwrap<AiDefinition>((await api.post(`/ai/definitions/${id}/restore-default`)).data),
  restoreDefinitions: async () =>
    unwrap<AiDefinition[]>((await api.post('/ai/definitions/restore-defaults')).data),
  searchAiAccounts: async (query: string) =>
    unwrap<AiAccount[]>(
      (await api.get('/ai/assignments/accounts/search', { params: { q: query } })).data,
    ),
  listAiAssignments: async (accountId: string) =>
    unwrap<AiAssignment[]>((await api.get('/ai/assignments', { params: { accountId } })).data),
  listAvailableDefinitions: async () =>
    unwrap<AiAvailableDefinition[]>((await api.get('/ai/available')).data),
  createAiAssignment: async (payload: {
    accountId: string;
    definitionId: string;
    enabled?: boolean;
  }) => unwrap<AiAssignment>((await api.post('/ai/assignments', payload)).data),
  updateAiAssignment: async (id: string, payload: { enabled: boolean }) =>
    unwrap<AiAssignment>((await api.patch(`/ai/assignments/${id}`, payload)).data),
  deleteAiAssignment: async (id: string) => api.delete(`/ai/assignments/${id}`),
  reorderAiAssignments: async (accountId: string, orderedAssignmentIds: string[]) =>
    unwrap<AiAssignment[]>(
      (await api.put('/ai/assignments/reorder', { accountId, orderedAssignmentIds })).data,
    ),
  listTools: async () => unwrap<AiTool[]>((await api.get('/ai/tools')).data),
  executeTool: async (
    name: string,
    input: Record<string, unknown> = {},
    options: { signal?: AbortSignal } = {},
  ) =>
    unwrap<AiToolResult>(
      (await api.post(`/ai/tools/${encodeURIComponent(name)}`, input, { signal: options.signal }))
        .data,
    ),
  chat: async (payload: {
    provider?: string;
    model?: string;
    definitionId?: string;
    conversationId?: string;
    messages: AiMessage[];
    toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown> }>;
  }) => unwrap<AiChatResult>((await api.post('/ai/chat', payload)).data),
  streamChat: async (
    payload: {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages: AiMessage[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown> }>;
    },
    onDelta: (content: string) => void,
    options: { signal?: AbortSignal; onStarted?: (runId: string) => void } = {},
  ) => {
    const response = await fetch(`${API_URL}/api/ai/chat/stream`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
    if (!response.ok) throw new Error(`AI stream failed (HTTP ${response.status})`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error('AI stream is unavailable');
    const decoder = new TextDecoder();
    let buffer = '';
    let completed: AiChatResult | null = null;
    const consume = (chunk: string) => {
      buffer += chunk;
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';
      for (const event of events) {
        const line = event.split('\n').find((value) => value.startsWith('data: '));
        if (!line) continue;
        const parsed = JSON.parse(line.slice(6)) as {
          type: string;
          content?: string;
          result?: AiChatResult;
          message?: string;
          runId?: string;
        };
        if (parsed.type === 'started' && parsed.runId) options.onStarted?.(parsed.runId);
        if (parsed.type === 'delta' && parsed.content) onDelta(parsed.content);
        if (parsed.type === 'completed' && parsed.result) completed = parsed.result;
        if (parsed.type === 'error') throw new Error(parsed.message ?? 'AI stream failed');
      }
    };
    let done = false;
    while (!done) {
      const chunk = await reader.read();
      done = chunk.done;
      if (done) {
        break;
      }
      consume(decoder.decode(chunk.value, { stream: true }));
    }
    if (!completed) throw new Error('AI stream ended without a completed result');
    return completed as AiChatResult;
  },
  cancelRun: async (id: string) =>
    unwrap<AiRun>((await api.post(`/ai/runs/${encodeURIComponent(id)}/cancel`)).data),
  resumeRun: async (id: string) =>
    unwrap<AiChatResult>((await api.post(`/ai/runs/${encodeURIComponent(id)}/resume`)).data),
  getCostMetrics: async () => unwrap<AiCostMetrics>((await api.get('/ai/metrics/cost')).data),
  listConversations: async (
    params: { page?: number; limit?: number; includeArchived?: boolean } = {},
  ) =>
    unwrap<{ data: AiConversation[]; page: number; limit: number; hasMore: boolean }>(
      (await api.get('/ai/conversations', { params })).data,
    ),
  getConversation: async (id: string) =>
    unwrap<AiConversation>((await api.get(`/ai/conversations/${encodeURIComponent(id)}`)).data),
  updateConversation: async (id: string, payload: { title?: string; archived?: boolean }) =>
    unwrap<AiConversation>(
      (await api.patch(`/ai/conversations/${encodeURIComponent(id)}`, payload)).data,
    ),
  getDiagnostics: async () => unwrap<DiagnosticsReport>((await api.get('/ai/diagnostics')).data),
};
