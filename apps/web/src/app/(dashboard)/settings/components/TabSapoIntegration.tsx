'use client'

import React from 'react'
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
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { customToast as toast } from '@/components/ui/toast-with-copy'
import { cn } from '@/lib/utils'

type SapoMode = 'INDEPENDENT' | 'SAPO_LINKED'

type GatewayMetadata = {
  gatewayBaseUrl?: string
  subdomain?: string
  locationId?: string | null
  webhookUrl?: string
  forwardUrl?: string
  topics?: string[]
  retentionDays?: number | null
  concurrency?: number | null
  rateDelayMs?: number | null
  maxBatchSize?: number | null
  hasAccessToken?: boolean
  hasSecretKey?: boolean
  configuredAt?: string
}

type SapoConnection = {
  id?: string
  tenantDomain?: string
  mode?: SapoMode
  isActive?: boolean
  scopes?: string | null
  updatedAt?: string
  metadata?: {
    gateway?: GatewayMetadata
  } | null
}

type SyncEvent = {
  id: string
  topic: string
  status: string
  receivedAt: string
  processedAt?: string | null
  errorMessage?: string | null
}

type SyncConflict = {
  id: string
  entityType: string
  externalId: string
  reason: string
  status: string
  createdAt: string
}

type SyncResponse = {
  success: boolean
  count: number
}

type GatewayDefaults = {
  webhookUrl: string
  forwardUrl: string
  topics: string[]
}

const MODE_OPTIONS: Array<{ value: SapoMode; label: string; description: string }> = [
  {
    value: 'INDEPENDENT',
    label: 'Doc lap',
    description: 'App cho phep sua san pham va ton kho truc tiep.',
  },
  {
    value: 'SAPO_LINKED',
    label: 'Phu thuoc Sapo',
    description: 'Sapo la nguon chinh; local chi doc va dong bo ve.',
  },
]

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
]

export function TabSapoIntegration() {
  const queryClient = useQueryClient()
  const [tenantDomain, setTenantDomain] = React.useState('')
  const [mode, setMode] = React.useState<SapoMode>('INDEPENDENT')
  const [gatewayBaseUrl, setGatewayBaseUrl] = React.useState('')
  const [subdomain, setSubdomain] = React.useState('')
  const [apiKey, setApiKey] = React.useState('')
  const [accessToken, setAccessToken] = React.useState('')
  const [secretKey, setSecretKey] = React.useState('')
  const [locationId, setLocationId] = React.useState('')
  const [webhookUrl, setWebhookUrl] = React.useState('')
  const [forwardUrl, setForwardUrl] = React.useState('')
  const [forwardSecret, setForwardSecret] = React.useState('')
  const [topicsText, setTopicsText] = React.useState(DEFAULT_TOPICS.join('\n'))
  const [retentionDays, setRetentionDays] = React.useState('30')
  const [concurrency, setConcurrency] = React.useState('2')
  const [rateDelayMs, setRateDelayMs] = React.useState('200')
  const [maxBatchSize, setMaxBatchSize] = React.useState('5')

  const connectionQuery = useQuery({
    queryKey: ['sapo', 'connection'],
    queryFn: async () => {
      const response = await api.get('/sapo/connection')
      return response.data as SapoConnection | null
    },
  })

  const eventsQuery = useQuery({
    queryKey: ['sapo', 'sync-events'],
    queryFn: async () => {
      const response = await api.get('/sapo/sync/events', { params: { limit: 8 } })
      return response.data as SyncEvent[]
    },
  })

  const conflictsQuery = useQuery({
    queryKey: ['sapo', 'sync-conflicts'],
    queryFn: async () => {
      const response = await api.get('/sapo/sync/conflicts', { params: { status: 'OPEN', limit: 8 } })
      return response.data as SyncConflict[]
    },
  })

  const gatewayDefaultsQuery = useQuery({
    queryKey: ['sapo', 'gateway-defaults', gatewayBaseUrl],
    enabled: Boolean(gatewayBaseUrl.trim()),
    queryFn: async () => {
      const response = await api.get('/sapo/gateway/defaults', {
        params: { gatewayBaseUrl: gatewayBaseUrl.trim() },
      })
      return response.data as GatewayDefaults
    },
  })

  React.useEffect(() => {
    if (!connectionQuery.data) return
    const connection = connectionQuery.data
    const gateway = connection.metadata?.gateway
    setTenantDomain(connection.tenantDomain ?? '')
    setMode(connection.mode ?? 'INDEPENDENT')
    setGatewayBaseUrl(gateway?.gatewayBaseUrl ?? '')
    setSubdomain(gateway?.subdomain ?? deriveSubdomain(connection.tenantDomain ?? ''))
    setLocationId(gateway?.locationId ?? '')
    setWebhookUrl(gateway?.webhookUrl ?? '')
    setForwardUrl(gateway?.forwardUrl ?? '')
    setTopicsText((gateway?.topics?.length ? gateway.topics : DEFAULT_TOPICS).join('\n'))
    setRetentionDays(String(gateway?.retentionDays ?? 30))
    setConcurrency(String(gateway?.concurrency ?? 2))
    setRateDelayMs(String(gateway?.rateDelayMs ?? 200))
    setMaxBatchSize(String(gateway?.maxBatchSize ?? 5))
    setAccessToken(gateway?.hasAccessToken ? '********' : '')
    setSecretKey(gateway?.hasSecretKey ? '********' : '')
    setForwardSecret(gateway?.configuredAt ? '********' : '')
  }, [connectionQuery.data])

  React.useEffect(() => {
    if (!tenantDomain || subdomain) return
    setSubdomain(deriveSubdomain(tenantDomain))
  }, [tenantDomain, subdomain])

  React.useEffect(() => {
    const defaults = gatewayDefaultsQuery.data
    if (!defaults) return
    if (!webhookUrl && defaults.webhookUrl) setWebhookUrl(defaults.webhookUrl)
    if (!forwardUrl && defaults.forwardUrl) setForwardUrl(defaults.forwardUrl)
    if (!topicsText.trim() && defaults.topics?.length) setTopicsText(defaults.topics.join('\n'))
  }, [forwardUrl, gatewayDefaultsQuery.data, topicsText, webhookUrl])

  const refreshSapoQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['sapo'] })
  }

  const saveConnectionMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/connection', {
        tenantDomain: tenantDomain.trim(),
        mode,
      })
      return response.data as SapoConnection
    },
    onSuccess: () => {
      toast.success('Da luu cau hinh Sapo')
      refreshSapoQueries()
    },
    onError: () => toast.error('Khong the luu cau hinh Sapo'),
  })

  const configureGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/configure', buildGatewayPayload())
      return response.data as { success: boolean }
    },
    onSuccess: () => {
      toast.success('Da luu cau hinh Webhook-SAPO')
      setAccessToken('********')
      setSecretKey('********')
      setForwardSecret('********')
      refreshSapoQueries()
    },
    onError: () => toast.error('Khong the luu gateway Webhook-SAPO'),
  })

  const testGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/test', {
        gatewayBaseUrl: gatewayBaseUrl.trim(),
        subdomain: subdomain.trim(),
        accessToken: accessToken === '********' ? undefined : accessToken.trim(),
      })
      return response.data
    },
    onSuccess: () => toast.success('Ket noi Sapo qua gateway thanh cong'),
    onError: () => toast.error('Test ket noi gateway that bai'),
  })

  const registerGatewayMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/gateway/register', {
        gatewayBaseUrl: gatewayBaseUrl.trim(),
        webhookUrl: webhookUrl.trim(),
        topics: parseTopics(topicsText),
      })
      return response.data as { count: number }
    },
    onSuccess: (result) => {
      toast.success(`Da dang ky ${result.count} webhook topic`)
      refreshSapoQueries()
    },
    onError: () => toast.error('Dang ky webhook topic that bai'),
  })

  const syncMutation = useMutation({
    mutationFn: async (target: 'locations' | 'products' | 'orders') => {
      const response = await api.post(`/sapo/sync/${target}`, {})
      return { target, result: response.data as SyncResponse }
    },
    onSuccess: ({ target, result }) => {
      toast.success(`Da dong bo ${target}: ${result.count}`)
      refreshSapoQueries()
    },
    onError: () => toast.error('Dong bo Sapo that bai'),
  })

  const reconcileMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/sapo/sync/reconcile', {})
      return response.data as { checked: number; conflicts: number }
    },
    onSuccess: (result) => {
      toast.success(`Da doi soat ${result.checked} mapping, conflict moi: ${result.conflicts}`)
      refreshSapoQueries()
    },
    onError: () => toast.error('Doi soat Sapo that bai'),
  })

  function buildGatewayPayload() {
    return {
      tenantDomain: tenantDomain.trim(),
      mode,
      gatewayBaseUrl: gatewayBaseUrl.trim(),
      subdomain: subdomain.trim(),
      apiKey: apiKey.trim() || undefined,
      accessToken: accessToken === '********' ? undefined : accessToken.trim() || undefined,
      secretKey: secretKey === '********' ? undefined : secretKey.trim() || undefined,
      locationId: locationId.trim() || undefined,
      webhookUrl: webhookUrl.trim() || undefined,
      forwardUrl: forwardUrl.trim() || undefined,
      forwardSecret: forwardSecret === '********' ? undefined : forwardSecret.trim() || undefined,
      topics: parseTopics(topicsText),
      retentionDays: toNumber(retentionDays),
      concurrency: toNumber(concurrency),
      rateDelayMs: toNumber(rateDelayMs),
      maxBatchSize: toNumber(maxBatchSize),
    }
  }

  const connection = connectionQuery.data
  const gateway = connection?.metadata?.gateway
  const isLinked = connection?.mode === 'SAPO_LINKED'
  const isGatewayReady = Boolean(gateway?.gatewayBaseUrl && gateway?.webhookUrl && gateway?.forwardUrl && gateway?.configuredAt)
  const isBusy =
    saveConnectionMutation.isPending ||
    configureGatewayMutation.isPending ||
    testGatewayMutation.isPending ||
    registerGatewayMutation.isPending ||
    syncMutation.isPending ||
    reconcileMutation.isPending

  return (
    <div className="flex min-h-[500px] w-full flex-col overflow-hidden rounded-3xl border border-border/60 bg-background-secondary shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 p-6">
        <div>
          <h2 className="flex items-center gap-3 text-lg font-bold text-foreground-base">
            <Link2 className="text-primary-500" size={24} />
            Sapo integration
          </h2>
          <p className="mt-1 text-sm text-foreground-secondary">
            Dong bo san pham, ton kho va don hang qua Webhook-SAPO va canonical commerce model.
          </p>
        </div>
        <StatusBadge isLinked={isLinked} isActive={Boolean(connection?.isActive)} gatewayReady={isGatewayReady} />
      </div>

      <div className="grid gap-6 bg-black/5 p-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-border/60 bg-background-elevated p-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
              <TextField label="Tenant domain" value={tenantDomain} onChange={setTenantDomain} placeholder="cutepets-pk.mysapogo.com" />
              <label className="space-y-2">
                <span className="text-xs font-bold uppercase text-foreground-muted">Mode</span>
                <select
                  value={mode}
                  onChange={(event) => setMode(event.target.value as SapoMode)}
                  className="h-11 w-full rounded-xl border border-border/60 bg-background-secondary px-3 text-sm font-semibold text-foreground-base outline-none focus:border-primary-500"
                >
                  {MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 rounded-xl border border-border/50 bg-background-secondary p-4 text-sm text-foreground-secondary">
              {MODE_OPTIONS.find((option) => option.value === mode)?.description}
              {isLinked && isGatewayReady ? (
                <span className="mt-2 flex items-center gap-2 font-semibold text-green-600">
                  <ShieldCheck size={15} />
                  Tu dong dong bo qua Webhook-SAPO.
                </span>
              ) : null}
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <PrimaryButton
                disabled={isBusy || !tenantDomain.trim()}
                busy={saveConnectionMutation.isPending}
                icon={<CheckCircle2 size={16} />}
                onClick={() => saveConnectionMutation.mutate()}
              >
                Luu cau hinh
              </PrimaryButton>
              <SecondaryButton onClick={refreshSapoQueries} icon={<RefreshCcw size={16} />}>
                Tai lai
              </SecondaryButton>
            </div>
          </section>

          <section className="rounded-2xl border border-border/60 bg-background-elevated p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground-base">
                <CloudCog size={18} className="text-primary-500" />
                Webhook-SAPO gateway
              </h3>
              <span className={cn('rounded-full px-3 py-1 text-xs font-bold', isGatewayReady ? 'bg-green-500/10 text-green-600' : 'bg-amber-500/10 text-amber-600')}>
                {isGatewayReady ? 'Da cau hinh' : 'Can cau hinh'}
              </span>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <TextField label="Gateway URL" value={gatewayBaseUrl} onChange={setGatewayBaseUrl} placeholder="https://sapo-webhook.example.com" />
              <TextField label="Sapo subdomain" value={subdomain} onChange={setSubdomain} placeholder="cutepets-pk" />
              <TextField label="Webhook URL" value={webhookUrl} onChange={setWebhookUrl} placeholder="https://gateway.example.com/api/webhook" />
              <TextField label="Forward URL" value={forwardUrl} onChange={setForwardUrl} placeholder="https://api.example.com/sapo/webhook/gateway" />
              <TextField label="Sapo API key" value={apiKey} onChange={setApiKey} placeholder="Optional" />
              <TextField label="Location ID" value={locationId} onChange={setLocationId} placeholder="54943" />
              <SecretField label="Access token" value={accessToken} onChange={setAccessToken} />
              <SecretField label="Secret key" value={secretKey} onChange={setSecretKey} />
              <SecretField label="Forward secret" value={forwardSecret} onChange={setForwardSecret} />
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-4">
              <TextField label="Retention days" value={retentionDays} onChange={setRetentionDays} placeholder="30" />
              <TextField label="Concurrency" value={concurrency} onChange={setConcurrency} placeholder="2" />
              <TextField label="Rate delay ms" value={rateDelayMs} onChange={setRateDelayMs} placeholder="200" />
              <TextField label="Batch size" value={maxBatchSize} onChange={setMaxBatchSize} placeholder="5" />
            </div>

            <label className="mt-4 block space-y-2">
              <span className="text-xs font-bold uppercase text-foreground-muted">Webhook topics</span>
              <textarea
                value={topicsText}
                onChange={(event) => setTopicsText(event.target.value)}
                rows={8}
                className="w-full resize-y rounded-xl border border-border/60 bg-background-secondary px-3 py-3 font-mono text-xs text-foreground-base outline-none focus:border-primary-500"
              />
            </label>

            <div className="mt-5 flex flex-wrap gap-3">
              <SecondaryButton
                disabled={isBusy || !gatewayBaseUrl.trim() || !subdomain.trim()}
                busy={testGatewayMutation.isPending}
                icon={<ShieldCheck size={16} />}
                onClick={() => testGatewayMutation.mutate()}
              >
                Test Sapo
              </SecondaryButton>
              <PrimaryButton
                disabled={isBusy || !tenantDomain.trim() || !gatewayBaseUrl.trim() || !subdomain.trim()}
                busy={configureGatewayMutation.isPending}
                icon={<KeyRound size={16} />}
                onClick={() => configureGatewayMutation.mutate()}
              >
                Save Gateway
              </PrimaryButton>
              <SecondaryButton
                disabled={isBusy || !gatewayBaseUrl.trim() || !webhookUrl.trim()}
                busy={registerGatewayMutation.isPending}
                icon={<CloudCog size={16} />}
                onClick={() => registerGatewayMutation.mutate()}
              >
                Register Webhooks
              </SecondaryButton>
            </div>
          </section>

          <section className="rounded-2xl border border-border/60 bg-background-elevated p-5">
            <h3 className="text-sm font-bold text-foreground-base">Dong bo thu cong</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <SyncButton label="Locations" busy={syncMutation.isPending} onClick={() => syncMutation.mutate('locations')} />
              <SyncButton label="Products" busy={syncMutation.isPending} onClick={() => syncMutation.mutate('products')} />
              <SyncButton label="Orders" busy={syncMutation.isPending} onClick={() => syncMutation.mutate('orders')} />
            </div>
            <button
              disabled={reconcileMutation.isPending}
              onClick={() => reconcileMutation.mutate()}
              className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-bold text-amber-600 transition-colors hover:bg-amber-500/15 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {reconcileMutation.isPending ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
              Doi soat mapping
            </button>
          </section>

          <section className="rounded-2xl border border-border/60 bg-background-elevated p-5">
            <h3 className="text-sm font-bold text-foreground-base">Event gan day</h3>
            <div className="mt-4 divide-y divide-border/50 overflow-hidden rounded-xl border border-border/50">
              {(eventsQuery.data ?? []).map((event) => (
                <div key={event.id} className="grid gap-2 bg-background-secondary p-3 text-sm md:grid-cols-[1fr_120px_160px]">
                  <span className="font-semibold text-foreground-base">{event.topic}</span>
                  <span className={cn('font-bold', event.status === 'FAILED' ? 'text-red-500' : 'text-foreground-secondary')}>
                    {event.status}
                  </span>
                  <span className="text-xs text-foreground-muted">{formatDate(event.receivedAt)}</span>
                </div>
              ))}
              {!eventsQuery.isLoading && (eventsQuery.data ?? []).length === 0 ? (
                <div className="bg-background-secondary p-4 text-sm text-foreground-muted">Chua co event dong bo.</div>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-2xl border border-border/60 bg-background-elevated p-5">
            <h3 className="text-sm font-bold text-foreground-base">Conflict dang mo</h3>
            <div className="mt-4 space-y-3">
              {(conflictsQuery.data ?? []).map((conflict) => (
                <div key={conflict.id} className="rounded-xl border border-red-500/20 bg-red-500/5 p-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-red-500">
                    <AlertTriangle size={15} />
                    {conflict.entityType}
                  </div>
                  <p className="mt-1 text-xs text-foreground-secondary">
                    {conflict.reason} - {conflict.externalId}
                  </p>
                </div>
              ))}
              {!conflictsQuery.isLoading && (conflictsQuery.data ?? []).length === 0 ? (
                <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 text-sm font-semibold text-green-600">
                  Khong co conflict dang mo.
                </div>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

function StatusBadge({ isLinked, isActive, gatewayReady }: { isLinked: boolean; isActive: boolean; gatewayReady: boolean }) {
  if (!isActive) {
    return (
      <span className="flex items-center gap-2 rounded-full bg-gray-500/10 px-3 py-1 text-xs font-bold text-foreground-muted">
        <XCircle size={14} />
        Chua ket noi
      </span>
    )
  }

  return (
    <span
      className={cn(
        'flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold',
        isLinked && gatewayReady ? 'bg-green-500/10 text-green-600' : isLinked ? 'bg-primary-500/10 text-primary-500' : 'bg-amber-500/10 text-amber-600',
      )}
    >
      <CheckCircle2 size={14} />
      {isLinked && gatewayReady ? 'Auto sync' : isLinked ? 'Managed by Sapo' : 'Independent'}
    </span>
  )
}

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <label className="space-y-2">
      <span className="text-xs font-bold uppercase text-foreground-muted">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-border/60 bg-background-secondary px-3 text-sm text-foreground-base outline-none focus:border-primary-500"
      />
    </label>
  )
}

function SecretField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="space-y-2">
      <span className="text-xs font-bold uppercase text-foreground-muted">{label}</span>
      <input
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="********"
        className="h-11 w-full rounded-xl border border-border/60 bg-background-secondary px-3 text-sm text-foreground-base outline-none focus:border-primary-500"
      />
    </label>
  )
}

function PrimaryButton({
  children,
  disabled,
  busy,
  icon,
  onClick,
}: {
  children: React.ReactNode
  disabled?: boolean
  busy?: boolean
  icon: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-2 rounded-xl bg-primary-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  )
}

function SecondaryButton({
  children,
  disabled,
  busy,
  icon,
  onClick,
}: {
  children: React.ReactNode
  disabled?: boolean
  busy?: boolean
  icon: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-2 rounded-xl border border-border/60 bg-background-secondary px-4 py-2 text-sm font-bold text-foreground-base transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  )
}

function SyncButton({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      disabled={busy}
      onClick={onClick}
      className="flex items-center justify-center gap-2 rounded-xl border border-border/60 bg-background-secondary px-4 py-3 text-sm font-bold text-foreground-base transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCcw size={16} />}
      {label}
    </button>
  )
}

function parseTopics(value: string) {
  return value
    .split(/\r?\n|,/)
    .map((topic) => topic.trim())
    .filter(Boolean)
}

function deriveSubdomain(value: string) {
  return value
    .replace(/^https?:\/\//, '')
    .replace(/\.mysapogo\.com\/?$/, '')
    .replace(/\/+$/, '')
}

function toNumber(value: string) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function formatDate(value: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('vi-VN')
}
