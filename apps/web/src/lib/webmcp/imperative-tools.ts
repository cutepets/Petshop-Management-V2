import { aiApi, type AiToolResult } from '@/lib/api/ai.api'
import type { WebMcpNavigator, WebMcpTool } from './feature-detection'

type ImperativeToolDefinition = Omit<WebMcpTool, 'execute'> & {
  backendTool: string
}

const pageFields = {
  type: 'object',
  additionalProperties: false,
  properties: {
    search: { type: 'string', maxLength: 100 },
    page: { type: 'integer', minimum: 1, maximum: 10000 },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
  },
}

export const imperativeToolDefinitions: ImperativeToolDefinition[] = [
  {
    name: 'search_pet_records',
    description: 'Tìm hồ sơ thú cưng theo tên, mã, giống hoặc chủ nuôi trong phạm vi được phép.',
    backendTool: 'search_pets',
    inputSchema: {
      ...pageFields,
      properties: { ...pageFields.properties, species: { type: 'string', maxLength: 80 }, customerId: { type: 'string', maxLength: 100 } },
    },
  },
  {
    name: 'inspect_order',
    description: 'Kiểm tra chi tiết một đơn hàng theo mã hoặc id, chỉ đọc dữ liệu.',
    backendTool: 'get_order',
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', minLength: 1, maxLength: 100 } } },
  },
  {
    name: 'analyze_inventory',
    description: 'Phân tích tình trạng tồn kho theo phạm vi chi nhánh được phép.',
    backendTool: 'get_inventory_summary',
    inputSchema: { type: 'object', additionalProperties: false, properties: { branchId: { type: 'string', maxLength: 100 } } },
  },
  {
    name: 'analyze_finance',
    description: 'Đọc tổng quan giao dịch tài chính trong khoảng thời gian được chọn.',
    backendTool: 'get_finance_summary',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { dateFrom: { type: 'string', maxLength: 30 }, dateTo: { type: 'string', maxLength: 30 }, branchId: { type: 'string', maxLength: 100 } },
    },
  },
  {
    name: 'list_conflicts',
    description: 'Liệt kê xung đột đồng bộ bên ngoài mà không thay đổi dữ liệu.',
    backendTool: 'list_sync_conflicts',
    inputSchema: { type: 'object', additionalProperties: false, properties: { status: { type: 'string', maxLength: 40 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
  },
  {
    name: 'run_diagnostics',
    description: 'Chạy chẩn đoán chỉ đọc cho đồng bộ và tồn kho, trả bằng chứng có cấu trúc.',
    backendTool: 'run_readonly_diagnostics',
    inputSchema: { type: 'object', additionalProperties: false, properties: { branchId: { type: 'string', maxLength: 100 } } },
  },
].filter((definition) => definition.backendTool !== 'list_sync_conflicts')

function isAiToolResult(value: unknown): value is AiToolResult {
  if (!value || typeof value !== 'object') return false
  const result = value as Partial<AiToolResult>
  return ['ok', 'empty', 'error'].includes(result.status ?? '') && typeof result.summary === 'string' && Array.isArray(result.findings) && Array.isArray(result.evidence) && Array.isArray(result.recommendedActions)
}

async function executeImperativeTool(definition: ImperativeToolDefinition, input: Record<string, unknown>) {
  return new Promise<AiToolResult>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebMCP tool timed out')), 15_000)
    aiApi.executeTool(definition.backendTool, input).then((result) => {
      clearTimeout(timer)
      if (!isAiToolResult(result)) {
        reject(new Error('WebMCP tool returned an invalid response shape'))
        return
      }
      resolve(result)
    }).catch((error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

export function registerImperativeTools() {
  const modelContext = (navigator as WebMcpNavigator).modelContext
  if (!modelContext?.registerTool) return () => undefined

  const registered: Array<{ name: string; cleanup?: () => void }> = []
  for (const definition of imperativeToolDefinitions) {
    const cleanup = modelContext.registerTool({
      name: definition.name,
      description: definition.description,
      inputSchema: definition.inputSchema,
      execute: (input) => executeImperativeTool(definition, input ?? {}),
    })
    registered.push({ name: definition.name, cleanup: typeof cleanup === 'function' ? cleanup : undefined })
  }

  return () => {
    for (const registration of registered) {
      if (registration.cleanup) registration.cleanup()
      else if (modelContext.unregisterTool) modelContext.unregisterTool(registration.name)
    }
  }
}
