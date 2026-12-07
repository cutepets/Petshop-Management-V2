import { aiApi, type AiToolResult } from '@/lib/api/ai.api';
import { getWebMcpModelContext } from './feature-detection';

type ImperativeToolDefinition = Omit<WebMCP.ModelContextTool, 'execute' | 'annotations'> & {
  backendTool: string;
  annotations: WebMCP.ToolAnnotations;
};

type WebMcpToolError = {
  error: string;
  code: string;
  retryable: boolean;
  suggestedActions?: string[];
};

type WebMcpToolResponse = {
  status: 'ok' | 'empty';
  summary: string;
  findingCount: number;
  evidenceCount: number;
  recommendedActions: string[];
};

const pageFields = {
  type: 'object',
  additionalProperties: false,
  properties: {
    search: { type: 'string', maxLength: 100 },
    page: { type: 'integer', minimum: 1, maximum: 10000 },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
  },
};

export const imperativeToolDefinitions: ImperativeToolDefinition[] = [
  {
    name: 'search_pet_records',
    description: 'Tìm hồ sơ thú cưng theo tên, mã, giống hoặc chủ nuôi trong phạm vi được phép.',
    backendTool: 'search_pets',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      ...pageFields,
      properties: {
        ...pageFields.properties,
        species: { type: 'string', maxLength: 80 },
        customerId: { type: 'string', maxLength: 100 },
      },
    },
  },
  {
    name: 'inspect_order',
    description: 'Kiểm tra chi tiết một đơn hàng theo mã hoặc id, chỉ đọc dữ liệu.',
    backendTool: 'get_order',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: { id: { type: 'string', minLength: 1, maxLength: 100 } },
    },
  },
  {
    name: 'analyze_inventory',
    description: 'Phân tích tình trạng tồn kho theo phạm vi chi nhánh được phép.',
    backendTool: 'get_inventory_summary',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { branchId: { type: 'string', maxLength: 100 } },
    },
  },
  {
    name: 'analyze_finance',
    description: 'Đọc tổng quan giao dịch tài chính trong khoảng thời gian được chọn.',
    backendTool: 'get_finance_summary',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dateFrom: { type: 'string', maxLength: 30 },
        dateTo: { type: 'string', maxLength: 30 },
        branchId: { type: 'string', maxLength: 100 },
      },
    },
  },
  {
    name: 'list_conflicts',
    description: 'Liệt kê xung đột đồng bộ bên ngoài mà không thay đổi dữ liệu.',
    backendTool: 'list_sync_conflicts',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        status: { type: 'string', maxLength: 40 },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: 'run_diagnostics',
    description: 'Chạy chẩn đoán chỉ đọc cho đồng bộ và tồn kho, trả bằng chứng có cấu trúc.',
    backendTool: 'run_readonly_diagnostics',
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { branchId: { type: 'string', maxLength: 100 } },
    },
  },
].filter((definition) => definition.backendTool !== 'list_sync_conflicts');

function isAiToolResult(value: unknown): value is AiToolResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<AiToolResult>;
  return (
    ['ok', 'empty', 'error'].includes(result.status ?? '') &&
    typeof result.summary === 'string' &&
    Array.isArray(result.findings) &&
    Array.isArray(result.evidence) &&
    Array.isArray(result.recommendedActions)
  );
}

function toWebMcpResponse(result: AiToolResult): WebMcpToolResponse | WebMcpToolError {
  const recommendedActions = result.recommendedActions
    .slice(0, 3)
    .map((action) => action.slice(0, 180));
  if (result.status === 'error') {
    return {
      error: result.summary.slice(0, 900) || 'The service could not complete this request.',
      code: 'TOOL_EXECUTION_FAILED',
      retryable: false,
      suggestedActions: recommendedActions,
    };
  }

  return {
    status: result.status,
    summary: result.summary.slice(0, 900),
    findingCount: result.findings.length,
    evidenceCount: result.evidence.length,
    recommendedActions,
  };
}

function toWebMcpError(error: unknown, timedOut: boolean, cancelled: boolean): WebMcpToolError {
  if (timedOut)
    return {
      error: 'The request timed out. Try a narrower query or retry later.',
      code: 'TOOL_TIMEOUT',
      retryable: true,
    };
  if (cancelled || (error instanceof DOMException && error.name === 'AbortError'))
    return {
      error: 'The request was cancelled before it completed.',
      code: 'TOOL_CANCELLED',
      retryable: true,
    };
  return {
    error: 'The service is unavailable. Retry shortly or refine the request.',
    code: 'TOOL_UNAVAILABLE',
    retryable: true,
  };
}

async function executeImperativeTool(
  definition: ImperativeToolDefinition,
  input: Record<string, unknown>,
  signal: AbortSignal,
) {
  const controller = new AbortController();
  let timedOut = false;
  let cancelled = signal.aborted;
  const cancel = () => {
    cancelled = true;
    controller.abort();
  };
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);

  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) controller.abort();

  try {
    const result = await aiApi.executeTool(definition.backendTool, input, {
      signal: controller.signal,
    });
    if (!isAiToolResult(result)) {
      return {
        error: 'The service returned an invalid response. Retry the request.',
        code: 'INVALID_TOOL_RESPONSE',
        retryable: true,
      } satisfies WebMcpToolError;
    }
    return toWebMcpResponse(result);
  } catch (error) {
    return toWebMcpError(error, timedOut, cancelled);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export function registerImperativeTools() {
  const modelContext = getWebMcpModelContext();
  if (!modelContext?.registerTool) return () => undefined;

  const controller = new AbortController();
  for (const definition of imperativeToolDefinitions) {
    void modelContext
      .registerTool(
        {
          name: definition.name,
          description: definition.description,
          inputSchema: definition.inputSchema,
          annotations: definition.annotations,
          execute: (input, { signal }) => executeImperativeTool(definition, input ?? {}, signal),
        },
        { signal: controller.signal },
      )
      .catch(() => undefined);
  }

  return () => controller.abort();
}
