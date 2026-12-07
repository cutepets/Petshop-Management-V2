'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { useAuthorization } from '@/hooks/useAuthorization';
import { aiApi, type DiagnosticFinding, type DiagnosticsReport } from '@/lib/api/ai.api';

const statusLabel = {
  healthy: 'Healthy',
  degraded: 'Attention',
  unavailable: 'Unavailable',
} as const;
const statusIcon = {
  healthy: CheckCircle2,
  degraded: TriangleAlert,
  unavailable: AlertCircle,
} as const;

export default function DiagnosticsPage() {
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const canRead = hasAnyPermission(['ai.view_audit']);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await aiApi.getDiagnostics());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load diagnostics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canRead) void load();
  }, [canRead, load]);

  if (authLoading)
    return <div className="p-8 text-sm text-foreground-muted">Checking access...</div>;
  if (!canRead)
    return (
      <div className="p-8 text-sm text-foreground-muted">
        You do not have permission to view diagnostics.
      </div>
    );

  return (
    <main className="mx-auto w-full max-w-[1500px] space-y-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-primary-500">
            <ShieldCheck size={18} />
            <span className="text-xs font-bold uppercase tracking-[0.18em]">Operations</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground-base">System diagnostics</h1>
          <p className="mt-1 text-sm text-foreground-muted">
            Read-only checks for API, data, infrastructure, and synchronization.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-border/60 bg-background-secondary px-3 py-2 text-sm font-semibold text-foreground-base hover:border-primary-500/50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </header>
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-500">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}
      {loading && !report && (
        <div className="flex items-center gap-2 text-sm text-foreground-muted">
          <Loader2 size={16} className="animate-spin" />
          Running read-only checks...
        </div>
      )}
      {report && (
        <>
          <section
            className={`rounded-xl border p-5 ${report.status === 'ok' ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/30 bg-amber-500/5'}`}
          >
            <div className="flex items-center gap-3">
              <CheckCircle2
                size={20}
                className={report.status === 'ok' ? 'text-emerald-500' : 'text-amber-500'}
              />
              <div>
                <h2 className="font-bold text-foreground-base">{report.summary}</h2>
                <p className="mt-1 flex items-center gap-1 text-xs text-foreground-muted">
                  <Clock3 size={13} />
                  Generated {new Date(report.generatedAt).toLocaleString()}
                </p>
              </div>
            </div>
          </section>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {report.findings.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </section>
          {report.recommendedActions.length > 0 && (
            <section className="rounded-xl border border-border/60 bg-background-secondary p-5">
              <h2 className="mb-3 text-sm font-bold text-foreground-base">Recommended actions</h2>
              <ul className="space-y-2 text-sm text-foreground-secondary">
                {report.recommendedActions.map((action) => (
                  <li key={action} className="flex gap-2">
                    <span className="text-amber-500">•</span>
                    {action}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}

function FindingCard({ finding }: { finding: DiagnosticFinding }) {
  const Icon = statusIcon[finding.status];
  const evidence = finding.evidence[0];
  return (
    <article className="rounded-xl border border-border/60 bg-background-secondary p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon
            size={18}
            className={
              finding.status === 'healthy'
                ? 'text-emerald-500'
                : finding.status === 'degraded'
                  ? 'text-amber-500'
                  : 'text-red-500'
            }
          />
          <h2 className="text-sm font-bold text-foreground-base">{finding.title}</h2>
        </div>
        <span className="text-[11px] text-foreground-muted">{statusLabel[finding.status]}</span>
      </div>
      <p className="mt-3 text-sm text-foreground-secondary">{finding.detail}</p>
      <div className="mt-4 border-t border-border/50 pt-3 text-xs text-foreground-muted">
        <p>Layer: {finding.layer}</p>
        {evidence && (
          <a
            href={
              evidence.ref?.startsWith('/')
                ? `${process.env.NEXT_PUBLIC_API_URL ?? ''}/api${evidence.ref}`
                : undefined
            }
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-primary-500 hover:underline"
          >
            Evidence: {evidence.ref ?? evidence.source}
            <ExternalLink size={12} />
          </a>
        )}
        <p className="mt-1">
          Checked: {evidence?.timestamp ? new Date(evidence.timestamp).toLocaleString() : 'unknown'}
        </p>
      </div>
    </article>
  );
}
