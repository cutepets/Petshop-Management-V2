/// <reference types="webmcp-types" />

export function getWebMcpModelContext() {
  if (typeof document === 'undefined') return undefined;
  return document.modelContext;
}

export function isWebMcpSupported(): boolean {
  if (typeof document === 'undefined') return false;

  const formPrototype = HTMLFormElement.prototype as HTMLFormElement & {
    toolname?: unknown;
  };

  return typeof getWebMcpModelContext()?.registerTool === 'function' || 'toolname' in formPrototype;
}

export function isWebMcpEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_WEBMCP !== 'false';
}
