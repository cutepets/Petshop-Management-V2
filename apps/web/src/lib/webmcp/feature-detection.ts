export type WebMcpNavigator = Navigator & {
  modelContext?: {
    provideContext?: (context: unknown) => void
    clearContext?: () => void
    registerTool?: (tool: WebMcpTool) => void | (() => void)
    unregisterTool?: (name: string) => void
  }
}

export type WebMcpTool = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute: (input: Record<string, unknown>) => Promise<unknown>
}

export function isWebMcpSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false

  const formPrototype = HTMLFormElement.prototype as HTMLFormElement & {
    toolname?: unknown
  }

  return 'modelContext' in (navigator as WebMcpNavigator) || 'toolname' in formPrototype
}

export function isWebMcpEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_WEBMCP !== 'false'
}
