'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudCog,
  KeyRound,
  Link2,
  Loader2,
  RefreshCcw,
  RotateCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { cn } from '@/lib/utils';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

type SapoMode = 'INDEPENDENT' | 'SAPO_LINKED';

type GatewayMetadata = {
  gatewayBaseUrl?: string;
  subdomain?: string;
  webhookUrl?: string;
  forwardUrl?: string;
  topics?: string[];
  retentionDays?: number | null;
  concurrency?: number | null;
  rateDelayMs?: number | null;
  maxBatchSize?: number | null;
  hasAccessToken?: boolean;
  hasSecretKey?: boolean;
  configuredAt?: string;
};

type SapoConnection = {
  id?: string;
  tenantDomain?: string;
  mode?: SapoMode;
  isActive?: boolean;
  scopes?: string | null;
  updatedAt?: string;
  metadata?: {
    gateway?: GatewayMetadata;
  } | null;
};

type SyncEvent = {
  id: string;
  topic: string;
  status: string;
  receivedAt: string;
  processedAt?: string | null;
  errorMessage?: string | null;
};

type SyncConflict = {
  id: string;
  entityType: string;
  externalId: string;
  reason: string;
  status: string;
  createdAt: string;
};

type SyncResponse = {
  success: boolean;
  count: number;
};

type GatewayDefaults = {
  webhookUrl: string;
  forwardUrl: string;
  topics: string[];
};

const MODE_OPTIONS: Array<{ value: SapoMode; label: string; description: string }> = [
  {
    value: 'INDEPENDENT',
    label: 'Độc lập',
    description: 'App cho phép sửa sản phẩm và tồn kho trực tiếp.',
  },
  {
    value: 'SAPO_LINKED',
    label: 'Phụ thuộc Sapo',
    description: 'Sapo là nguồn chính; local chỉ đọc và đồng bộ về.',
  },
];

const DEFAULT_TOPICS = [
  'products/create',
  'products/update',
  'products/delete',
  'orders/create',
  'orders/update',
  'orders/cancelled',
  'orders/finalized',
  'orders/fulfilled',
  'orders/paid',
  'stock_transfers/create',
  'stock_transfers/update',
  'stock_transfers/cancel',
  'stock_transfers/receive',
  'stock_transfers/ship',
  'purchase_orders/create',
  'purchase_orders/update',
  'purchase_orders/cancelled',
  'purchase_orders/active',
  'purchase_orders/close',
  'purchase_orders/receipts',
  'purchase_orders/transactions',
  'purchase_orders/refunds',
];

export function TabSapoIntegration() {
  const queryClient = useQueryClient();
  const [tenantDomain, setTenantDomain] = React.useState('');
  const [mode, setMode] = React.useState<SapoMode>('INDEPENDENT');
  const [gatewayBaseUrl, setGatewayBaseUrl] = React.useState('');
  const [subdomain, setSubdomain] = React.useState('');
  const [apiKey, setApiKey] = React.useState('');
  const [accessToken, setAccessToken] = React.useState('');
  const [secretKey, setSecretKey] = React.useState('');
  const [webhookUrl, setWebhookUrl] = React.useState('');
  const [forwardUrl, setForwardUrl] = React.useState('');
  const [forwardSecret, setForwardSecret] = React.useState('');
  const [topicsText, setTopicsText] = React.useState(DEFAULT_TOPICS.join('\n'));
  const [retentionDays, setRetentionDays] = React.useState('30');
  const [concurrency, setConcurrency] = React.useState('2');
  const [rateDelayMs, setRateDelayMs] = React.useState('200');
  const [maxBatchSize, setMaxBatchSize] = React.useState('5');

  const connectionQuery = useQuery({
    queryKey: ['sapo', 'connection'],
    queryFn: async () => {
      const response = await api.get('/sapo/connection');
      return response.data as SapoConnection | null;
    },
  });

  const eventsQuery = useQuery({
    queryKey: ['sapo', 'sync-events'],
    queryFn: async () => {
      const response = await api.get('/sapo/sync/events', { params: { limit: 8 } });
      return response.data as SyncEvent[];
    },
  });

  const conflictsQuery = useQuery({
    queryKey: ['sapo', 'sync-conflicts'],
    queryFn: async () => {
      const response = await api.get('/sapo/sync/conflicts', {
        params: { status: 'OPEN', limit: 8 },
      });
      return response.data as SyncConflict[];
    },
  });

  const gatewayDefaultsQuery = useQuery({
    queryKey: ['sapo', 'gateway-defaults', gatewayBaseUrl],
    enabled: Boolean(gatewayBaseUrl.trim()),
    queryFn: async () => {
      const response = await api.get('/sapo/gateway/defaults', {
        params: { gatewayBaseUrl: gatewayBaseUrl.trim() },
      });
      return response.data as GatewayDefaults;
    },
  });

  React.useEffect(() => {
    if (!connectionQuery.data) return;
    const connection = connectionQuery.data;
    const gateway = connection.metadata?.gateway;
    setTenantDomain(connection.tenantDomain ?? '');
    setMode(connection.mode ?? 'INDEPENDENT');
    setGatewayBaseUrl(gateway?.gatewayBaseUrl ?? '');
    setSubdomain(gateway?.subdomain ?? deriveSubdomain(connection.tenantDomain ?? ''));
    setWebhookUrl(gateway?.webhookUrl ?? '');
    setForwardUrl(gateway?.forwardUrl ?? '');
    setTopicsText((gateway?.topics?.length ? gateway.topics : DEFAULT_TOPICS).join('\n'));
    setRetentionDays(String(gateway?.retentionDays ?? 30));
    setConcurrency(String(gateway?.concurrency ?? 2));
    setRateDelayMs(String(gateway?.rateDelayMs ?? 200));
    setMaxBatchSize(String(gateway?.maxBatchSize ?? 5));
    setAccessToken(gateway?.hasAccessToken ? '********' : '');
    setSecretKey(gateway?.hasSecretKey ? '********' : '');
    setForwardSecret(gateway?.configuredAt ? '********' : '');
  }, [connectionQuery.data]);

  React.useEffect(() => {
    if (!tenantDomain || subdomain) return;
    setSubdomain(deriveSubdomain(tenantDomain));
  }, [tenantDomain, subdomain]);

  React.useEffect(() => {
    const defaults = gatewayDefaultsQuery.data;
    if (!defaults) return;
    if (!webhookUrl && defaults.webhookUrl) setWebhookUrl(defaults.webhookUrl);
    if (!forwardUrl && defaults.forwardUrl) setForwardUrl(defaults.forwardUrl);
    if (!topicsText.trim() && defaults.topics?.length) setTopicsText(defaults.topics.join('\n'));
  }, [forwardUrl, gatewayDefaultsQuery.data, topicsText, webhookUrl]);

  const refreshSapoQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['sapo'] });
  };

  const saveConnectionMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/connection', {
        tenantDomain: tenantDomain.trim(),
        mode,
      });
      return response.data as SapoConnection;
    },
    onSuccess: () => {
      toast.success('Đã lưu cấu hình');
      refreshSapoQueries();
    },
    onError: () => toast.error('Không thể lưu cấu hình'),
  });

  const configureGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/configure', buildGatewayPayload());
      return response.data as { success: boolean };
    },
    onSuccess: () => {
      toast.success('Đã lưu cấu hình Webhook-SAPO');
      setAccessToken('********');
      setSecretKey('********');
      setForwardSecret('********');
      refreshSapoQueries();
    },
    onError: () => toast.error('Không thể lưu gateway Webhook-SAPO'),
  });

  const testGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/test', {
        gatewayBaseUrl: gatewayBaseUrl.trim(),
        subdomain: subdomain.trim(),
        accessToken: accessToken === '********' ? undefined : accessToken.trim(),
      });
      return response.data;
    },
    onSuccess: () => toast.success('Kết nối Sapo qua gateway thành công'),
    onError: () => toast.error('Test kết nối gateway thất bại'),
  });

  const registerGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/register', {
        gatewayBaseUrl: gatewayBaseUrl.trim(),
        webhookUrl: webhookUrl.trim(),
        topics: parseTopics(topicsText),
      });
      return response.data as { count: number };
    },
    onSuccess: (result) => {
      toast.success(`Đã đăng ký ${result.count} webhook topic`);
      refreshSapoQueries();
    },
    onError: () => toast.error('Đăng ký webhook topic thất bại'),
  });

  const syncMutation = useMutation({
    mutationFn: async (target: 'locations' | 'products' | 'orders') => {
      const response = await api.post(`/sapo/sync/${target}`, {});
      return { target, result: response.data as SyncResponse };
    },
    onSuccess: ({ target, result }) => {
      toast.success(`Đã đồng bộ ${target}: ${result.count}`);
      refreshSapoQueries();
    },
    onError: () => toast.error('Đồng bộ Sapo thất bại'),
  });

  const reconcileMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/sync/reconcile', {});
      return response.data as { checked: number; conflicts: number };
    },
    onSuccess: (result) => {
      toast.success(`Đã đối soát ${result.checked} mapping, conflict mới: ${result.conflicts}`);
      refreshSapoQueries();
    },
    onError: () => toast.error('Đối soát Sapo thất bại'),
  });

  function buildGatewayPayload() {
    return {
      tenantDomain: tenantDomain.trim(),
      mode,
      gatewayBaseUrl: gatewayBaseUrl.trim(),
      subdomain: subdomain.trim(),
      apiKey: apiKey.trim() || undefined,
      accessToken: accessToken === '********' ? undefined : accessToken.trim() || undefined,
      secretKey: secretKey === '********' ? undefined : secretKey.trim() || undefined,
      webhookUrl: webhookUrl.trim() || undefined,
      forwardUrl: forwardUrl.trim() || undefined,
      forwardSecret: forwardSecret === '********' ? undefined : forwardSecret.trim() || undefined,
      topics: parseTopics(topicsText),
      retentionDays: toNumber(retentionDays),
      concurrency: toNumber(concurrency),
      rateDelayMs: toNumber(rateDelayMs),
      maxBatchSize: toNumber(maxBatchSize),
    };
  }

  const connection = connectionQuery.data;
  const gateway = connection?.metadata?.gateway;
  const isLinked = connection?.mode === 'SAPO_LINKED';
  const isGatewayReady = Boolean(
    gateway?.gatewayBaseUrl && gateway?.webhookUrl && gateway?.forwardUrl && gateway?.configuredAt,
  );
  const isBusy =
    saveConnectionMutation.isPending ||
    configureGatewayMutation.isPending ||
    testGatewayMutation.isPending ||
    registerGatewayMutation.isPending ||
    syncMutation.isPending ||
    reconcileMutation.isPending;

  return (
    <div className="border-border bg-background-secondary flex w-full flex-col overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
            <Link2 size={15} />
          </div>
          <div>
            <h2 className="text-foreground-base text-[14px] font-semibold">Tích hợp Sapo</h2>
            <p className="text-foreground-muted text-[12px]">
              Cấu hình kết nối domain Sapo, Webhook-SAPO gateway và đồng bộ thủ công.
            </p>
          </div>
        </div>
        <StatusBadge
          isLinked={isLinked}
          isActive={Boolean(connection?.isActive)}
          gatewayReady={isGatewayReady}
        />
      </div>

      <div className="bg-background-base/50 grid gap-4 p-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <section className="border-border bg-background-secondary rounded-xl border p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
              <TextField
                label="Tenant domain"
                value={tenantDomain}
                onChange={setTenantDomain}
                placeholder="domain.mysapogo.com"
              />
              <label className="space-y-1.5">
                <span className="text-foreground-secondary block text-[12px] font-semibold">
                  Chế độ vận hành
                </span>
                <select
                  value={mode}
                  onChange={(event) => setMode(event.target.value as SapoMode)}
                  className={uiSelectClass}
                >
                  {MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="border-border bg-background-base text-foreground-secondary mt-3 rounded-lg border p-3 text-xs">
              {MODE_OPTIONS.find((option) => option.value === mode)?.description}
              {isLinked && isGatewayReady ? (
                <span className="mt-1.5 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck size={14} />
                  Tự động đồng bộ qua Webhook-SAPO.
                </span>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <PrimaryButton
                disabled={isBusy || !tenantDomain.trim()}
                busy={saveConnectionMutation.isPending}
                icon={<CheckCircle2 size={15} />}
                onClick={() => saveConnectionMutation.mutate()}
              >
                Lưu cấu hình
              </PrimaryButton>
              <SecondaryButton onClick={refreshSapoQueries} icon={<RefreshCcw size={15} />}>
                Tải lại
              </SecondaryButton>
            </div>
          </section>

          <section className="border-border bg-background-secondary rounded-xl border p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-foreground-base flex items-center gap-2 text-[13.5px] font-semibold">
                <CloudCog size={16} className="text-primary-600 dark:text-primary-400" />
                Webhook-SAPO gateway
              </h3>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                  isGatewayReady
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
                )}
              >
                {isGatewayReady ? 'Đã cấu hình' : 'Cần cấu hình'}
              </span>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <TextField
                label="Gateway URL"
                value={gatewayBaseUrl}
                onChange={setGatewayBaseUrl}
                placeholder="https://sapo-webhook.example.com"
              />
              <TextField
                label="Sapo subdomain"
                value={subdomain}
                onChange={setSubdomain}
                placeholder="domain"
              />
              <TextField
                label="Webhook URL"
                value={webhookUrl}
                onChange={setWebhookUrl}
                placeholder="https://gateway.example.com/api/webhook"
              />
              <TextField
                label="Forward URL"
                value={forwardUrl}
                onChange={setForwardUrl}
                placeholder="https://api.example.com/sapo/webhook/gateway"
              />
              <TextField
                label="Sapo API key"
                value={apiKey}
                onChange={setApiKey}
                placeholder="Optional"
              />
              <SecretField label="Access token" value={accessToken} onChange={setAccessToken} />
              <SecretField label="Secret key" value={secretKey} onChange={setSecretKey} />
              <SecretField
                label="Forward secret"
                value={forwardSecret}
                onChange={setForwardSecret}
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <TextField
                label="Retention days"
                value={retentionDays}
                onChange={setRetentionDays}
                placeholder="30"
              />
              <TextField
                label="Concurrency"
                value={concurrency}
                onChange={setConcurrency}
                placeholder="2"
              />
              <TextField
                label="Rate delay ms"
                value={rateDelayMs}
                onChange={setRateDelayMs}
                placeholder="200"
              />
              <TextField
                label="Batch size"
                value={maxBatchSize}
                onChange={setMaxBatchSize}
                placeholder="5"
              />
            </div>

            <label className="mt-3 block space-y-1.5">
              <span className="text-foreground-secondary block text-[12px] font-semibold">
                Webhook topics
              </span>
              <textarea
                value={topicsText}
                onChange={(event) => setTopicsText(event.target.value)}
                rows={6}
                className={cn(uiTextareaClass, 'resize-y font-mono text-xs')}
              />
            </label>

            <div className="mt-4 flex flex-wrap gap-2">
              <SecondaryButton
                disabled={isBusy || !gatewayBaseUrl.trim() || !subdomain.trim()}
                busy={testGatewayMutation.isPending}
                icon={<ShieldCheck size={15} />}
                onClick={() => testGatewayMutation.mutate()}
              >
                Test Sapo
              </SecondaryButton>
              <PrimaryButton
                disabled={
                  isBusy || !tenantDomain.trim() || !gatewayBaseUrl.trim() || !subdomain.trim()
                }
                busy={configureGatewayMutation.isPending}
                icon={<KeyRound size={15} />}
                onClick={() => configureGatewayMutation.mutate()}
              >
                Save Gateway
              </PrimaryButton>
              <SecondaryButton
                disabled={isBusy || !gatewayBaseUrl.trim() || !webhookUrl.trim()}
                busy={registerGatewayMutation.isPending}
                icon={<CloudCog size={15} />}
                onClick={() => registerGatewayMutation.mutate()}
              >
                Register Webhooks
              </SecondaryButton>
            </div>
          </section>

          <section className="border-border bg-background-secondary rounded-xl border p-4">
            <h3 className="text-foreground-base text-[13.5px] font-semibold">Đồng bộ thủ công</h3>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <SyncButton
                label="Locations"
                busy={syncMutation.isPending}
                onClick={() => syncMutation.mutate('locations')}
              />
              <SyncButton
                label="Products"
                busy={syncMutation.isPending}
                onClick={() => syncMutation.mutate('products')}
              />
              <SyncButton
                label="Orders"
                busy={syncMutation.isPending}
                onClick={() => syncMutation.mutate('orders')}
              />
            </div>
            <button
              type="button"
              disabled={reconcileMutation.isPending}
              onClick={() => reconcileMutation.mutate()}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:text-amber-300"
            >
              {reconcileMutation.isPending ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RotateCw size={14} />
              )}
              Đối soát mapping
            </button>
          </section>

          <section className="border-border bg-background-secondary rounded-xl border p-4">
            <h3 className="text-foreground-base text-[13.5px] font-semibold">Event gần đây</h3>
            <div className="divide-border border-border mt-3 divide-y overflow-hidden rounded-lg border">
              {(eventsQuery.data ?? []).map((event) => (
                <div
                  key={event.id}
                  className="bg-background-base grid gap-2 px-3 py-2.5 text-xs md:grid-cols-[1fr_110px_150px]"
                >
                  <span className="text-foreground-base truncate font-semibold">{event.topic}</span>
                  <span
                    className={cn(
                      'font-semibold',
                      event.status === 'FAILED' ? 'text-red-500' : 'text-foreground-secondary',
                    )}
                  >
                    {event.status}
                  </span>
                  <span className="text-foreground-muted tabular-nums">
                    {formatDate(event.receivedAt)}
                  </span>
                </div>
              ))}
              {!eventsQuery.isLoading && (eventsQuery.data ?? []).length === 0 ? (
                <div className="bg-background-base text-foreground-muted p-3.5 text-xs">
                  Chưa có event đồng bộ.
                </div>
              ) : null}
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-4">
          <section className="border-border bg-background-secondary rounded-xl border p-4">
            <h3 className="text-foreground-base text-[13.5px] font-semibold">Conflict đang mở</h3>
            <div className="mt-3 space-y-2.5">
              {(conflictsQuery.data ?? []).map((conflict) => (
                <div
                  key={conflict.id}
                  className="rounded-lg border border-red-500/25 bg-red-500/5 p-3"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400">
                    <AlertTriangle size={14} />
                    {conflict.entityType}
                  </div>
                  <p className="text-foreground-secondary mt-1 text-xs">
                    {conflict.reason} - {conflict.externalId}
                  </p>
                </div>
              ))}
              {!conflictsQuery.isLoading && (conflictsQuery.data ?? []).length === 0 ? (
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Không có conflict đang mở.
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({
  isLinked,
  isActive,
  gatewayReady,
}: {
  isLinked: boolean;
  isActive: boolean;
  gatewayReady: boolean;
}) {
  if (!isActive) {
    return (
      <span className="text-foreground-muted flex items-center gap-2 rounded-full bg-gray-500/10 px-3 py-1 text-xs font-bold">
        <XCircle size={14} />
        Chưa kết nối
      </span>
    );
  }

  return (
    <span
      className={cn(
        'flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold',
        isLinked && gatewayReady
          ? 'bg-green-500/10 text-green-600'
          : isLinked
            ? 'bg-primary-500/10 text-primary-500'
            : 'bg-amber-500/10 text-amber-600',
      )}
    >
      <CheckCircle2 size={14} />
      {isLinked && gatewayReady ? 'Auto sync' : isLinked ? 'Managed by Sapo' : 'Independent'}
    </span>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="min-w-0 space-y-1.5">
      <span className="text-foreground-secondary block text-[12px] font-semibold">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={uiInputClass}
      />
    </label>
  );
}

function SecretField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 space-y-1.5">
      <span className="text-foreground-secondary block text-[12px] font-semibold">{label}</span>
      <input
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="********"
        className={uiInputClass}
      />
    </label>
  );
}

function PrimaryButton({
  children,
  disabled,
  busy,
  icon,
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  busy?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={uiButtonPrimaryClass}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  disabled,
  busy,
  icon,
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  busy?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={uiButtonSecondaryClass}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

function SyncButton({
  label,
  busy,
  onClick,
}: {
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={cn(uiButtonSecondaryClass, 'w-full')}
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
      {label}
    </button>
  );
}

function parseTopics(value: string) {
  return value
    .split(/\r?\n|,/)
    .map((topic) => topic.trim())
    .filter(Boolean);
}

function deriveSubdomain(value: string) {
  return value
    .replace(/^https?:\/\//, '')
    .replace(/\.mysapogo\.com\/?$/, '')
    .replace(/\/+$/, '');
}

function toNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatDate(value: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('vi-VN');
}
