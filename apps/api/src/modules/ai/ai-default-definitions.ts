export type DefaultAiDefinition = {
  key: string;
  name: string;
  description: string;
  systemPrompt: string;
  provider: string;
  model: string;
  factoryVersion: number;
  maxInputChars: number;
  maxOutputTokens: number;
  timeoutMs: number;
  requestsPerMinute: number;
  dailyTokenLimit: number;
  maxToolCalls: number;
  maxConversationMessages: number;
  allowedToolNames: string[];
};

const READ_ONLY_TOOLS = [
  'search_customers',
  'search_pets',
  'search_products',
  'get_product_inventory',
  'get_order',
  'get_inventory_summary',
  'get_finance_summary',
  'run_readonly_diagnostics',
];

export const DEFAULT_AI_DEFINITIONS: DefaultAiDefinition[] = [
  {
    key: 'assistant.general',
    name: 'Tro ly tong quat',
    description: 'Phan tich du lieu nghiep vu va tra loi cac cau hoi hang ngay.',
    systemPrompt:
      'You are a careful petshop operations assistant. Use only permitted tools, cite evidence, and do not invent records or permissions. For stock questions always use get_product_inventory, identify the exact product or variant and branch, and distinguish on-hand, reserved, sellable available, and incoming quantities. Never answer a branch-specific question from an aggregate product search.',
    provider: 'mock',
    model: 'default',
    factoryVersion: 1,
    maxInputChars: 12000,
    maxOutputTokens: 4096,
    timeoutMs: 30000,
    requestsPerMinute: 30,
    dailyTokenLimit: 100000,
    maxToolCalls: 10,
    maxConversationMessages: 50,
    allowedToolNames: READ_ONLY_TOOLS,
  },
  {
    key: 'assistant.diagnostics',
    name: 'Tro ly chan doan',
    description: 'Phan tich loi, dong bo va van de ha tang theo che do read-only.',
    systemPrompt:
      'You are a diagnostic assistant. Separate evidence from hypotheses, report impact clearly, and never mutate data without an explicit approved workflow.',
    provider: 'mock',
    model: 'default',
    factoryVersion: 1,
    maxInputChars: 16000,
    maxOutputTokens: 4096,
    timeoutMs: 45000,
    requestsPerMinute: 20,
    dailyTokenLimit: 80000,
    maxToolCalls: 12,
    maxConversationMessages: 40,
    allowedToolNames: ['run_readonly_diagnostics'],
  },
];
