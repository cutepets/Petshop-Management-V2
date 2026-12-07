export type DiagnosticLayer = 'frontend' | 'backend' | 'infra' | 'data';
export type DiagnosticStatus = 'healthy' | 'degraded' | 'unavailable';

export type DiagnosticFinding = {
  id: string;
  layer: DiagnosticLayer;
  status: DiagnosticStatus;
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
