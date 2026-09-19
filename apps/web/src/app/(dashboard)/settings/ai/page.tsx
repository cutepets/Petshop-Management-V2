'use client'

import { FormEvent, useEffect, useMemo, useState, type DragEvent } from 'react'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  KeyRound,
  Loader2,
  Plus,
  Power,
  Save,
  Server,
  Trash2,
  Wifi,
  X,
} from 'lucide-react'
import { useAuthorization } from '@/hooks/useAuthorization'
import {
  aiApi,
  type AiCredential,
  type AiDefinition,
  type AiProviderCapability,
} from '@/lib/api/ai.api'
import { AiManagementPanel } from './ai-management-panel'

type CredentialForm = {
  provider: string
  authMethod: AiCredential['authMethod']
  apiKey: string
  model: string
  baseUrl: string
  tokenLimit: number
  scope: AiCredential['scope']
  definitionId: string
  enabled: boolean
}

type ConnectionMode = AiCredential['authMethod']

const emptyForm: CredentialForm = {
  provider: 'openai',
  authMethod: 'API_KEY',
  apiKey: '',
  model: '',
  baseUrl: '',
  tokenLimit: 4096,
  scope: 'USER',
  definitionId: '',
  enabled: true,
}

const providerNames: Record<string, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  claude: 'Claude',
  mock: 'Mock',
}

const accountLoginProviders = [
  {
    provider: 'gemini',
    label: 'Login with Gemini',
    description: 'Mo Google de xac nhan tai khoan Gemini.',
  },
  {
    provider: 'claude',
    label: 'Login with Claude',
    description: 'Mo luong OAuth Claude khi backend da cau hinh.',
  },
  {
    provider: 'openai',
    label: 'Login with OpenAI / Codex',
    description: 'Mo luong OAuth OpenAI/Codex khi backend da cau hinh.',
  },
] as const

export default function AiSettingsPage() {
  const { hasPermission, isLoading } = useAuthorization()
  const [credentials, setCredentials] = useState<AiCredential[]>([])
  const [definitions, setDefinitions] = useState<AiDefinition[]>([])
  const [providerCapabilities, setProviderCapabilities] = useState<AiProviderCapability[]>([])
  const [form, setForm] = useState<CredentialForm>(emptyForm)
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const canRead = hasPermission('ai.manage_credentials') || hasPermission('ai.manage_definitions')
  const canWrite = hasPermission('ai.manage_credentials') || hasPermission('ai.manage_definitions')
  const definitionMap = useMemo(
    () => new Map(definitions.map((definition) => [definition.id, definition])),
    [definitions],
  )
  const capabilityMap = useMemo(
    () => new Map(providerCapabilities.map((capability) => [capability.provider, capability])),
    [providerCapabilities],
  )
  const editingCredential = editingId
    ? credentials.find((item) => item.id === editingId)
    : undefined
  const needsNewApiKey =
    form.authMethod === 'API_KEY' &&
    (!editingCredential || editingCredential.authMethod !== 'API_KEY') &&
    !form.apiKey.trim()

  const load = async () => {
    try {
      const [nextCredentials, nextDefinitions, nextCapabilities] = await Promise.all([
        aiApi.listCredentials(),
        aiApi.listDefinitions(),
        aiApi.listProviderCapabilities(),
      ])
      setCredentials(nextCredentials)
      setDefinitions(nextDefinitions)
      setProviderCapabilities(nextCapabilities)
    } catch {
      setNotice({ type: 'error', text: 'Khong tai duoc cau hinh AI.' })
    }
  }

  useEffect(() => {
    if (!isLoading && canRead) void load()
  }, [canRead, isLoading])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const oauthStatus = params.get('oauth')
    if (!oauthStatus) return
    const provider = params.get('provider') ?? 'AI'
    const code = params.get('code')
    setNotice({
      type: oauthStatus === 'success' ? 'success' : 'error',
      text:
        oauthStatus === 'success'
          ? `Da ket noi tai khoan ${provider}.`
          : `Dang nhap ${provider} that bai${code ? ` (${code})` : ''}.`,
    })
    window.history.replaceState({}, '', window.location.pathname)
  }, [])

  const openAdd = (mode: ConnectionMode) => {
    setAddMenuOpen(false)
    setEditingId(null)
    setForm({ ...emptyForm, authMethod: mode })
    setIsModalOpen(true)
    setNotice(null)
  }

  const openEdit = (credential: AiCredential) => {
    setAddMenuOpen(false)
    setEditingId(credential.id)
    setForm({
      provider: credential.provider,
      authMethod: credential.authMethod,
      apiKey: '',
      model: credential.model ?? '',
      baseUrl: credential.baseUrl ?? '',
      tokenLimit: credential.tokenLimit,
      scope: credential.scope,
      definitionId: credential.definitionId ?? '',
      enabled: credential.enabled,
    })
    setIsModalOpen(true)
    setNotice(null)
  }

  const closeModal = () => {
    if (!saving) {
      setAddMenuOpen(false)
      setEditingId(null)
      setForm({ ...emptyForm })
      setIsModalOpen(false)
    }
  }

  const persistCredential = async (provider = form.provider) => {
    const previous = editingId ? credentials.find((item) => item.id === editingId) : undefined
    const payload = {
      provider,
      authMethod: form.authMethod,
      model: form.model,
      baseUrl: form.baseUrl,
      tokenLimit: Number(form.tokenLimit),
      scope: form.scope,
      enabled: form.enabled,
      ...(form.authMethod === 'API_KEY' && form.apiKey.trim()
        ? { apiKey: form.apiKey.trim() }
        : {}),
    }
    const saved = editingId
      ? await aiApi.updateCredential(editingId, payload)
      : await aiApi.createCredential(payload)
    if (form.definitionId) {
      await aiApi.attachCredential(form.definitionId, saved.id)
      if (previous?.definitionId && previous.definitionId !== form.definitionId)
        await aiApi.detachCredentialFromAi(previous.definitionId, saved.id)
    } else if (previous?.definitionId) {
      await aiApi.detachCredentialFromAi(previous.definitionId, saved.id)
    }
    await load()
    setEditingId(saved.id)
    setForm((current) => ({ ...current, provider, authMethod: saved.authMethod }))
    window.dispatchEvent(new Event('ai-credentials-changed'))
    return saved
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!canWrite || saving || needsNewApiKey) return
    setSaving(true)
    setNotice(null)
    try {
      await persistCredential()
      closeModal()
      setNotice({ type: 'success', text: 'Da luu cau hinh AI.' })
    } catch (cause) {
      setNotice({
        type: 'error',
        text: cause instanceof Error ? cause.message : 'Khong luu duoc cau hinh AI.',
      })
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (credential: AiCredential) => {
    if (!canWrite) return
    try {
      const updated = await aiApi.updateCredential(credential.id, { enabled: !credential.enabled })
      setCredentials((items) => items.map((item) => (item.id === updated.id ? updated : item)))
    } catch {
      setNotice({ type: 'error', text: 'Khong cap nhat duoc trang thai AI.' })
    }
  }

  const test = async (id: string) => {
    setTesting(id)
    setNotice(null)
    try {
      const result = await aiApi.testCredential(id)
      setNotice({
        type: result.success ? 'success' : 'error',
        text: result.success
          ? 'Ket noi AI thanh cong.'
          : (result.message ?? 'AI khong phan hoi hop le.'),
      })
      if (result.credential)
        setCredentials((items) => items.map((item) => (item.id === id ? result.credential! : item)))
    } catch {
      setNotice({ type: 'error', text: 'Khong kiem tra duoc ket noi AI.' })
    } finally {
      setTesting(null)
    }
  }

  const startAccountLogin = async (provider: string) => {
    if (!canWrite || saving) return
    setSaving(true)
    setNotice(null)
    try {
      const saved = await persistCredential(provider)
      const response = await aiApi.startAccountLogin(saved.id)
      if (response.authorizationUrl) {
        window.location.assign(response.authorizationUrl)
        return
      }
      setNotice({
        type: 'error',
        text: response.message ?? 'OAuth chua duoc cau hinh cho provider nay.',
      })
    } catch (cause) {
      setNotice({
        type: 'error',
        text: cause instanceof Error ? cause.message : 'Khong bat dau duoc dang nhap tai khoan.',
      })
    } finally {
      setSaving(false)
    }
  }

  const disconnectAccount = async () => {
    if (!editingId || saving) return
    setSaving(true)
    try {
      const updated = await aiApi.disconnectAccount(editingId)
      setCredentials((items) => items.map((item) => (item.id === updated.id ? updated : item)))
      setNotice({ type: 'success', text: 'Da ngat ket noi tai khoan AI.' })
    } catch {
      setNotice({ type: 'error', text: 'Khong ngat ket noi duoc tai khoan AI.' })
    } finally {
      setSaving(false)
    }
  }

  const remove = async (credential: AiCredential) => {
    if (
      !canWrite ||
      !window.confirm(`Xoa cau hinh ${providerNames[credential.provider] ?? credential.provider}?`)
    )
      return
    try {
      await aiApi.deleteCredential(credential.id)
      setCredentials((items) => items.filter((item) => item.id !== credential.id))
      if (editingId === credential.id) closeModal()
      window.dispatchEvent(new Event('ai-credentials-changed'))
      setNotice({ type: 'success', text: 'Da xoa cau hinh AI.' })
    } catch {
      setNotice({ type: 'error', text: 'Khong xoa duoc cau hinh AI.' })
    }
  }

  const reorder = async (targetId: string) => {
    if (!canWrite || !draggedId || draggedId === targetId) return
    const previous = credentials
    const next = [...credentials]
    const from = next.findIndex((item) => item.id === draggedId)
    const to = next.findIndex((item) => item.id === targetId)
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
    setCredentials(next)
    setDraggedId(null)
    try {
      setCredentials(await aiApi.reorderCredentials(next.map((item) => item.id)))
    } catch {
      setCredentials(previous)
      setNotice({ type: 'error', text: 'Khong luu duoc thu tu uu tien AI.' })
    }
  }

  const renderCredentialDetails = () => (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-foreground-muted text-xs font-semibold">
          Model
          <input
            value={form.model}
            onChange={(event) => setForm({ ...form, model: event.target.value })}
            placeholder="gpt-5.6-luna"
            className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
          />
        </label>
        <label className="text-foreground-muted text-xs font-semibold">
          Token limit
          <input
            type="number"
            min={1}
            max={200000}
            value={form.tokenLimit}
            onChange={(event) => setForm({ ...form, tokenLimit: Number(event.target.value) })}
            className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
          />
        </label>
      </div>
      <label className="text-foreground-muted block text-xs font-semibold">
        Base URL
        <input
          type="url"
          value={form.baseUrl}
          onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
          placeholder="Mac dinh cua provider"
          className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-foreground-muted text-xs font-semibold">
          Gan dinh nghia
          <select
            value={form.definitionId}
            onChange={(event) => setForm({ ...form, definitionId: event.target.value })}
            className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
          >
            <option value="">Chua gan dinh nghia</option>
            {definitions
              .filter((definition) => definition.enabled)
              .map((definition) => (
                <option key={definition.id} value={definition.id}>
                  {definition.name}
                </option>
              ))}
          </select>
        </label>
        <label className="text-foreground-muted text-xs font-semibold">
          Pham vi credential
          <select
            value={form.scope}
            onChange={(event) =>
              setForm({ ...form, scope: event.target.value as AiCredential['scope'] })
            }
            className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
          >
            <option value="USER">Tai khoan cua toi</option>
            <option value="WORKSPACE">Workspace</option>
            <option value="SYSTEM">Toan he thong</option>
          </select>
        </label>
      </div>
      <label className="text-foreground-base flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.enabled}
          onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
        />
        Kich hoat AI
      </label>
    </>
  )

  const renderCredentialFooter = () => (
    <div className="border-border/50 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
      <div>
        {editingId && (
          <button
            type="button"
            onClick={() => {
              const credential = credentials.find((item) => item.id === editingId)
              if (credential) void remove(credential)
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/20 px-3 py-2 text-xs text-red-500"
          >
            <Trash2 size={14} />
            Xoa AI
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={closeModal}
          className="border-border/60 inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm"
        >
          <X size={16} />
          Huy
        </button>
        <button
          type="submit"
          disabled={saving || needsNewApiKey}
          className="bg-primary-500 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Save size={16} />
          {saving ? 'Dang luu...' : editingId ? 'Luu thay doi' : 'Luu cau hinh'}
        </button>
      </div>
    </div>
  )

  if (isLoading)
    return <div className="text-foreground-muted p-8 text-sm">Dang kiem tra quyen truy cap...</div>
  if (!canRead)
    return <div className="text-foreground-muted p-8 text-sm">Ban khong co quyen quan ly AI.</div>

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 py-8">
      <header>
        <div className="text-primary-500 mb-2 flex items-center gap-2">
          <KeyRound size={18} />
          <span className="text-xs font-bold uppercase tracking-[0.18em]">AI settings</span>
        </div>
        <h1 className="text-foreground-base text-2xl font-bold">Cau hinh AI</h1>
        <p className="text-foreground-muted mt-1 text-sm">
          AI o tren duoc thu truoc; neu loi he thong se thu AI tiep theo.
        </p>
      </header>
      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${notice.type === 'success' ? 'border-emerald-500/20 text-emerald-600' : 'border-red-500/20 text-red-500'}`}
        >
          <AlertCircle size={16} />
          {notice.text}
        </div>
      )}

      <section className="border-border/60 bg-background-secondary rounded-2xl border p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-primary-500 flex items-center gap-2">
              <Server size={17} />
              <span className="text-xs font-bold uppercase tracking-[0.16em]">AI providers</span>
            </div>
            <h2 className="text-foreground-base mt-1 text-xl font-bold">Danh sach AI</h2>
            <p className="text-foreground-muted mt-1 text-sm">
              Keo AI de thay doi uu tien. AI tren cung duoc uu tien nhat.
            </p>
          </div>
          {canWrite && (
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((open) => !open)}
                className="bg-primary-500 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-white"
              >
                <Plus size={15} />
                Them AI
                <ChevronDown size={14} />
              </button>
              {addMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Loai ket noi AI"
                  className="border-border/60 bg-background-secondary absolute right-0 z-10 mt-2 w-64 rounded-xl border p-1.5 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openAdd('ACCOUNT_LOGIN')}
                    className="hover:bg-background-base flex w-full items-start gap-3 rounded-lg p-3 text-left"
                  >
                    <KeyRound size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <span className="text-foreground-base text-sm font-semibold">
                      Login Account
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openAdd('API_KEY')}
                    className="hover:bg-background-base flex w-full items-start gap-3 rounded-lg p-3 text-left"
                  >
                    <Server size={16} className="text-primary-500 mt-0.5 shrink-0" />
                    <span className="text-foreground-base text-sm font-semibold">API Key</span>
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
        {credentials.length === 0 ? (
          <div className="border-border/60 text-foreground-muted rounded-xl border border-dashed p-8 text-center text-sm">
            Chua co cau hinh AI.
          </div>
        ) : (
          <div className="divide-border/50 border-border/60 divide-y overflow-hidden rounded-xl border">
            {credentials.map((credential, index) => (
              <div
                key={credential.id}
                draggable={canWrite}
                onDragStart={() => setDraggedId(credential.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event: DragEvent) => {
                  event.preventDefault()
                  void reorder(credential.id)
                }}
                className="bg-background-base hover:bg-background-secondary flex items-center gap-3 px-3 py-3 transition"
              >
                <GripVertical
                  size={17}
                  className="text-foreground-muted shrink-0 cursor-grab"
                  aria-hidden="true"
                />
                <span className="text-primary-500 w-6 text-center text-sm font-bold">
                  {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => openEdit(credential)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="bg-primary-500/10 text-primary-500 rounded-lg p-2">
                    <Server size={17} />
                  </span>
                  <span className="min-w-0">
                    <span className="text-foreground-base flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span>{providerNames[credential.provider] ?? credential.provider}</span>
                      <span
                        className={`text-[10px] uppercase ${credential.enabled ? 'text-emerald-500' : 'text-amber-600'}`}
                      >
                        {credential.enabled ? 'enabled' : 'disabled'}
                      </span>
                    </span>
                    <span className="text-foreground-muted mt-1 block truncate font-mono text-xs">
                      {credential.authMethod === 'ACCOUNT_LOGIN'
                        ? credential.accountEmail || 'Dang nhap tai khoan'
                        : credential.maskedApiKey || 'Chua co API key'}{' '}
                      · {credential.model || 'default'} ·{' '}
                      {definitionMap.get(credential.definitionId ?? '')?.name ??
                        'Chua gan dinh nghia'}
                    </span>
                  </span>
                </button>
                <span className="text-foreground-muted hidden text-right text-xs md:block">
                  <span className="text-foreground-base block">{credential.authStatus}</span>
                  <span>
                    {credential.lastValidatedAt
                      ? new Date(credential.lastValidatedAt).toLocaleString()
                      : 'Chua test'}
                  </span>
                </span>
                {canWrite && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void toggle(credential)}
                      aria-label={
                        credential.enabled
                          ? `Tat ${credential.provider}`
                          : `Bat ${credential.provider}`
                      }
                      title={credential.enabled ? 'Tat AI' : 'Bat AI'}
                      className={`rounded-lg p-2 ${credential.enabled ? 'text-emerald-600' : 'text-foreground-muted'} hover:bg-background-secondary`}
                    >
                      <Power size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void test(credential.id)}
                      disabled={testing === credential.id}
                      aria-label={`Test ${credential.provider}`}
                      title="Test ket noi"
                      className="text-foreground-muted hover:bg-background-secondary rounded-lg p-2"
                    >
                      {testing === credential.id ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Wifi size={15} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(credential)}
                      aria-label={`Xoa ${credential.provider}`}
                      title="Xoa AI"
                      className="rounded-lg p-2 text-red-500 hover:bg-red-500/5"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
                <ChevronRight
                  size={16}
                  className="text-foreground-muted shrink-0"
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        )}
        <div className="text-foreground-muted mt-4 flex items-center gap-2 text-xs">
          <Check size={14} className="text-emerald-500" />
          API key duoc ma hoa o backend va khong hien plaintext.
        </div>
      </section>

      <AiManagementPanel
        canRead={canRead}
        canWrite={canWrite}
        definitions={definitions}
        onDefinitionsChange={setDefinitions}
      />

      {isModalOpen && form.authMethod === 'API_KEY' ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onMouseDown={closeModal}
        >
          <div
            className="border-border/60 bg-background-secondary max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-api-key-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-primary-500 text-xs font-bold uppercase tracking-[0.16em]">
                  API key connection
                </p>
                <h2
                  id="ai-api-key-dialog-title"
                  className="text-foreground-base mt-1 text-xl font-bold"
                >
                  {editingId ? 'Chi tiet va sua AI' : 'Them AI bang API key'}
                </h2>
                <p className="text-foreground-muted mt-1 text-sm">
                  API key duoc ma hoa va chi duoc su dung o backend.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Dong"
                title="Dong"
                className="text-foreground-muted hover:bg-background-base rounded-lg p-2"
              >
                <X size={18} />
              </button>
            </div>
            {canWrite ? (
              <form onSubmit={save} className="space-y-4">
                <label className="text-foreground-muted block text-xs font-semibold">
                  Provider
                  <select
                    value={form.provider}
                    onChange={(event) => setForm({ ...form, provider: event.target.value })}
                    className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="gemini">Gemini</option>
                    <option value="claude">Claude</option>
                    <option value="mock">Mock</option>
                  </select>
                </label>
                <label className="text-foreground-muted block text-xs font-semibold">
                  API key
                  <input
                    required={needsNewApiKey}
                    type="password"
                    autoComplete="new-password"
                    value={form.apiKey}
                    onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
                    placeholder={editingId ? 'Bo trong de giu key hien tai' : 'Nhap key'}
                    className="border-border/60 bg-background-base mt-1.5 h-10 w-full rounded-lg border px-3 text-sm"
                  />
                </label>
                {renderCredentialDetails()}
                {renderCredentialFooter()}
              </form>
            ) : (
              <p className="text-foreground-muted text-sm">Ban chi co quyen xem cau hinh AI.</p>
            )}
          </div>
        </div>
      ) : null}

      {isModalOpen && form.authMethod === 'ACCOUNT_LOGIN' ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onMouseDown={closeModal}
        >
          <div
            className="border-border/60 bg-background-secondary max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-account-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-primary-500 text-xs font-bold uppercase tracking-[0.16em]">
                  Account connection
                </p>
                <h2
                  id="ai-account-dialog-title"
                  className="text-foreground-base mt-1 text-xl font-bold"
                >
                  {editingId ? 'Chi tiet va sua AI' : 'Dang nhap AI bang tai khoan'}
                </h2>
                <p className="text-foreground-muted mt-1 text-sm">
                  Chon provider de mo trang web hoac app va xac nhan dang nhap. Khong nhap email,
                  cookie hay token vao form nay.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Dong"
                title="Dong"
                className="text-foreground-muted hover:bg-background-base rounded-lg p-2"
              >
                <X size={18} />
              </button>
            </div>
            {canWrite ? (
              <form onSubmit={save} className="space-y-4">
                <div className="border-primary-500/20 bg-primary-500/5 rounded-xl border p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-foreground-base text-sm font-semibold">Chon provider</p>
                      <p className="text-foreground-muted mt-1 text-xs">
                        Provider chua cau hinh OAuth se hien trang thai va khong the bam ket noi.
                      </p>
                    </div>
                    <KeyRound size={18} className="text-primary-500 shrink-0" />
                  </div>
                  <div className="grid gap-2">
                    {accountLoginProviders.map((option) => {
                      const capability = capabilityMap.get(option.provider)
                      const selected = form.provider === option.provider
                      return (
                        <button
                          key={option.provider}
                          type="button"
                          disabled={saving || !capability?.configured}
                          onClick={() => void startAccountLogin(option.provider)}
                          className={
                            selected
                              ? 'border-primary-500 ring-primary-500/30 bg-background-base flex items-center justify-between gap-3 rounded-lg border p-3 text-left ring-1 transition disabled:cursor-not-allowed disabled:opacity-50'
                              : 'border-border/60 bg-background-base hover:border-primary-500/50 flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50'
                          }
                        >
                          <span className="min-w-0">
                            <span className="text-foreground-base block text-sm font-semibold">
                              {option.label}
                            </span>
                            <span className="text-foreground-muted mt-1 block text-xs">
                              {option.description}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-[10px] font-semibold uppercase">
                            {capability?.configured
                              ? 'Ket noi'
                              : (capability?.message ?? 'Chua san sang')}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="text-foreground-muted mt-3 text-xs">
                    Dang chon:{' '}
                    <span className="text-foreground-base font-semibold">
                      {providerNames[form.provider] ?? form.provider}
                    </span>
                    {editingCredential?.authStatus ? (
                      <span> · Trang thai: {editingCredential.authStatus}</span>
                    ) : null}
                  </div>
                  {editingId ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void disconnectAccount()}
                        disabled={saving}
                        className="border-border/60 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
                      >
                        <Power size={14} />
                        Ngat ket noi
                      </button>
                    </div>
                  ) : null}
                </div>
                {renderCredentialDetails()}
                {renderCredentialFooter()}
              </form>
            ) : (
              <p className="text-foreground-muted text-sm">Ban chi co quyen xem cau hinh AI.</p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
