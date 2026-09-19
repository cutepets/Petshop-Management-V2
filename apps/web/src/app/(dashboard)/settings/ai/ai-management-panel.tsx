'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Check, ClipboardList, Pencil, Plus, Power, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { aiApi, type AiDefinition, type AiTool } from '@/lib/api/ai.api'

type Props = {
  canRead: boolean
  canWrite: boolean
  definitions: AiDefinition[]
  onDefinitionsChange: (definitions: AiDefinition[]) => void
}

type DefinitionForm = {
  name: string
  description: string
  systemPrompt: string
  maxInputChars: number
  maxOutputTokens: number
  timeoutMs: number
  requestsPerMinute: number
  dailyTokenLimit: number
  maxToolCalls: number
  maxConversationMessages: number
  allowedToolNames: string[]
  enabled: boolean
}

const emptyForm: DefinitionForm = {
  name: '', description: '', systemPrompt: '', maxInputChars: 12000, maxOutputTokens: 4096,
  timeoutMs: 30000, requestsPerMinute: 30, dailyTokenLimit: 100000, maxToolCalls: 10,
  maxConversationMessages: 50, allowedToolNames: [], enabled: true,
}

const toForm = (definition: AiDefinition): DefinitionForm => ({
  name: definition.name,
  description: definition.description ?? '',
  systemPrompt: definition.systemPrompt,
  maxInputChars: definition.maxInputChars,
  maxOutputTokens: definition.maxOutputTokens,
  timeoutMs: definition.timeoutMs,
  requestsPerMinute: definition.requestsPerMinute,
  dailyTokenLimit: definition.dailyTokenLimit,
  maxToolCalls: definition.maxToolCalls,
  maxConversationMessages: definition.maxConversationMessages,
  allowedToolNames: definition.allowedToolNames,
  enabled: definition.enabled,
})

const toPayload = (form: DefinitionForm) => ({
  name: form.name.trim(),
  description: form.description.trim() || undefined,
  systemPrompt: form.systemPrompt.trim(),
  enabled: form.enabled,
  allowedToolNames: form.allowedToolNames,
  maxInputChars: Number(form.maxInputChars),
  maxOutputTokens: Number(form.maxOutputTokens),
  timeoutMs: Number(form.timeoutMs),
  requestsPerMinute: Number(form.requestsPerMinute),
  dailyTokenLimit: Number(form.dailyTokenLimit),
  maxToolCalls: Number(form.maxToolCalls),
  maxConversationMessages: Number(form.maxConversationMessages),
})

const permissionGroup = (permission: string) => permission.includes('.read') ? 'Quyen doc' : permission.includes('.update') ? 'Quyen ghi' : 'Quyen he thong'

export function AiManagementPanel({ canRead, canWrite, definitions, onDefinitionsChange }: Props) {
  const [tools, setTools] = useState<AiTool[]>([])
  const [form, setForm] = useState<DefinitionForm>({ ...emptyForm })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const groupedTools = useMemo(() => ({
    read: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen doc'),
    write: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen ghi'),
    system: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen he thong'),
  }), [tools])

  useEffect(() => {
    if (!canRead) return
    void aiApi.listTools().then(setTools).catch(() => setNotice('Khong tai duoc danh sach quyen AI.'))
  }, [canRead])

  const openAdd = () => { setEditingId(null); setForm({ ...emptyForm }); setIsModalOpen(true); setNotice(null) }
  const openDetail = (definition: AiDefinition) => { setEditingId(definition.id); setForm(toForm(definition)); setIsModalOpen(true); setNotice(null) }
  const closeModal = () => { if (!busy) { setEditingId(null); setIsModalOpen(false); setForm({ ...emptyForm }) } }
  const replaceDefinition = (updated: AiDefinition) => onDefinitionsChange(definitions.map((item) => item.id === updated.id ? updated : item))

  const saveDefinition = async (event: FormEvent) => {
    event.preventDefault()
    if (!canWrite || busy) return
    setBusy(true); setNotice(null)
    try {
      const payload = toPayload(form)
      const result = editingId ? await aiApi.updateDefinition(editingId, payload) : await aiApi.createDefinition(payload)
      onDefinitionsChange(editingId ? definitions.map((item) => item.id === result.id ? result : item) : [...definitions, result])
      setBusy(false)
      closeModal(); setNotice('Da luu dinh nghia AI.')
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : 'Khong luu duoc dinh nghia AI.') }
    finally { setBusy(false) }
  }

  const toggle = async (definition: AiDefinition) => {
    if (!canWrite || busy) return
    setBusy(true); setNotice(null)
    try { const updated = await aiApi.updateDefinition(definition.id, { enabled: !definition.enabled }); replaceDefinition(updated); if (editingId === definition.id) setForm((current) => ({ ...current, enabled: updated.enabled })) }
    catch { setNotice('Khong cap nhat duoc trang thai dinh nghia.') }
    finally { setBusy(false) }
  }

  const restore = async (definition: AiDefinition) => {
    if (!canWrite || busy || !window.confirm('Khoi phuc dinh nghia nay ve mac dinh?')) return
    setBusy(true); setNotice(null)
    try { const result = await aiApi.restoreDefinition(definition.id); replaceDefinition(result); setForm(toForm(result)); setNotice('Da khoi phuc dinh nghia mac dinh.') }
    catch { setNotice('Khong khoi phuc duoc dinh nghia.') }
    finally { setBusy(false) }
  }

  const restoreAll = async () => {
    if (!canWrite || busy || !window.confirm('Khoi phuc tat ca dinh nghia he thong ve mac dinh?')) return
    setBusy(true); setNotice(null)
    try { onDefinitionsChange(await aiApi.restoreDefinitions()); setNotice('Da khoi phuc cac dinh nghia mac dinh.') }
    catch { setNotice('Khong khoi phuc duoc cac dinh nghia.') }
    finally { setBusy(false) }
  }

  const remove = async (definition: AiDefinition) => {
    if (!canWrite || definition.source === 'SYSTEM' || !window.confirm('Xoa dinh nghia tuy chinh nay?')) return
    setBusy(true); setNotice(null)
    try { await aiApi.deleteDefinition(definition.id); onDefinitionsChange(definitions.filter((item) => item.id !== definition.id)); setBusy(false); closeModal(); setNotice('Da xoa dinh nghia.') }
    catch { setNotice('Khong xoa duoc dinh nghia.') }
    finally { setBusy(false) }
  }

  const toggleTool = (name: string) => setForm((current) => ({ ...current, allowedToolNames: current.allowedToolNames.includes(name) ? current.allowedToolNames.filter((item) => item !== name) : [...current.allowedToolNames, name] }))

  if (!canRead) return null

  return <section className="space-y-5 border-t border-border/60 pt-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-primary-500"><ClipboardList size={17} /><span className="text-xs font-bold uppercase tracking-[0.16em]">AI definitions</span></div><h2 className="mt-1 text-xl font-bold text-foreground-base">Dinh nghia AI</h2><p className="mt-1 text-sm text-foreground-muted">Prompt, quyen truy cap va gioi han runtime cua tung vai tro AI.</p></div><div className="flex items-center gap-2">{canWrite && <button type="button" onClick={() => void restoreAll()} className="inline-flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs font-semibold"><RotateCcw size={15} />Khoi phuc mac dinh</button>}{canWrite && <button type="button" onClick={openAdd} aria-label="Them dinh nghia" title="Them dinh nghia" className="rounded-lg bg-primary-500 p-2 text-white"><Plus size={16} /></button>}</div></div>
    {notice && <div className="flex items-center gap-2 rounded-lg border border-primary-500/20 bg-primary-500/5 p-3 text-sm text-foreground-muted"><Check size={16} className="text-primary-500" />{notice}</div>}
    {definitions.length === 0 ? <div className="rounded-xl border border-dashed border-border/60 p-8 text-center text-sm text-foreground-muted">Chua co dinh nghia AI.</div> : <div className="divide-y divide-border/50 overflow-hidden rounded-xl border border-border/60">{definitions.map((definition) => <button key={definition.id} type="button" onClick={() => openDetail(definition)} className="flex w-full items-center gap-3 bg-background-secondary px-4 py-3 text-left transition hover:bg-background-base"><span className="rounded-lg bg-primary-500/10 p-2 text-primary-500"><Pencil size={16} /></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground-base"><span className="truncate">{definition.name}</span><span className="text-[10px] uppercase text-foreground-muted">{definition.source}</span><span className={`text-[10px] uppercase ${definition.enabled ? 'text-emerald-500' : 'text-amber-600'}`}>{definition.enabled ? 'enabled' : 'disabled'}</span></span><span className="mt-1 block truncate text-xs text-foreground-muted">{definition.key} · {definition.allowedToolNames.length} tool · {definition.maxOutputTokens.toLocaleString()} output tokens</span></span><span className="hidden text-right text-xs text-foreground-muted sm:block">Revision {definition.currentRevision}</span><span className="text-foreground-muted">›</span></button>)}</div>}

    {isModalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="presentation" onMouseDown={closeModal}><div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border/60 bg-background-secondary p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="ai-definition-dialog-title" onMouseDown={(event) => event.stopPropagation()}><div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-500">AI definition</p><h2 id="ai-definition-dialog-title" className="mt-1 text-xl font-bold text-foreground-base">{editingId ? 'Chi tiet va sua dinh nghia' : 'Them dinh nghia moi'}</h2><p className="mt-1 text-sm text-foreground-muted">Model va provider duoc chon o cau hinh AI.</p></div><button type="button" onClick={closeModal} aria-label="Dong" title="Dong" className="rounded-lg p-2 text-foreground-muted hover:bg-background-base"><X size={18} /></button></div>{canWrite ? <form onSubmit={saveDefinition} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-foreground-muted">Ten<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1.5 h-10 w-full rounded-lg border border-border/60 bg-background-base px-3 text-sm" /></label><label className="text-xs font-semibold text-foreground-muted">Trang thai<select value={form.enabled ? 'enabled' : 'disabled'} onChange={(event) => setForm({ ...form, enabled: event.target.value === 'enabled' })} className="mt-1.5 h-10 w-full rounded-lg border border-border/60 bg-background-base px-3 text-sm"><option value="enabled">Dang bat</option><option value="disabled">Dang tat</option></select></label></div><label className="block text-xs font-semibold text-foreground-muted">Mo ta<input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1.5 h-10 w-full rounded-lg border border-border/60 bg-background-base px-3 text-sm" /></label><label className="block text-xs font-semibold text-foreground-muted">System prompt<textarea required value={form.systemPrompt} onChange={(event) => setForm({ ...form, systemPrompt: event.target.value })} rows={6} className="mt-1.5 w-full resize-y rounded-lg border border-border/60 bg-background-base p-3 text-sm" /></label><div><p className="mb-2 text-xs font-semibold text-foreground-muted">Quyen va tool duoc phep</p>{tools.length === 0 ? <p className="rounded-lg border border-border/60 p-3 text-xs text-foreground-muted">Khong tai duoc danh sach tool.</p> : <div className="grid gap-2 sm:grid-cols-2">{(['read', 'write', 'system'] as const).map((group) => <div key={group} className="space-y-2 rounded-lg border border-border/60 bg-background-base p-3"><p className="text-xs font-semibold text-foreground-base">{group === 'read' ? 'Quyen doc' : group === 'write' ? 'Quyen ghi' : 'Quyen he thong'}</p>{groupedTools[group].map((tool) => <label key={tool.name} className="flex items-start gap-2 text-xs text-foreground-muted"><input type="checkbox" checked={form.allowedToolNames.includes(tool.name)} onChange={() => toggleTool(tool.name)} /><span><span className="block font-medium text-foreground-base">{tool.name}</span><span>{tool.permission}</span></span></label>)}</div>)}</div>}</div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([['maxInputChars', 'Ky tu input'], ['maxOutputTokens', 'Token output'], ['timeoutMs', 'Timeout ms'], ['maxToolCalls', 'So lan goi tool']] as const).map(([field, label]) => <label key={field} className="text-xs font-semibold text-foreground-muted">{label}<input type="number" value={form[field]} onChange={(event) => setForm({ ...form, [field]: Number(event.target.value) })} className="mt-1.5 h-9 w-full rounded-lg border border-border/60 bg-background-base px-2.5 text-sm" /></label>)}</div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{([['requestsPerMinute', 'Requests/phut'], ['dailyTokenLimit', 'Token/ngay'], ['maxConversationMessages', 'So tin nhan']] as const).map(([field, label]) => <label key={field} className="text-xs font-semibold text-foreground-muted">{label}<input type="number" value={form[field]} onChange={(event) => setForm({ ...form, [field]: Number(event.target.value) })} className="mt-1.5 h-9 w-full rounded-lg border border-border/60 bg-background-base px-2.5 text-sm" /></label>)}</div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-4"><div className="flex gap-2">{editingId && <button type="button" onClick={() => { const definition = definitions.find((item) => item.id === editingId); if (definition) void toggle(definition) }} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs"><Power size={14} />{form.enabled ? 'Tat dinh nghia' : 'Bat dinh nghia'}</button>}{editingId && definitions.find((item) => item.id === editingId)?.source === 'SYSTEM' && <button type="button" onClick={() => { const definition = definitions.find((item) => item.id === editingId); if (definition) void restore(definition) }} disabled={busy} aria-label="Khoi phuc mac dinh" title="Khoi phuc mac dinh" className="rounded-lg border border-border/60 p-2 text-foreground-muted"><RotateCcw size={15} /></button>}{editingId && definitions.find((item) => item.id === editingId)?.source !== 'SYSTEM' && <button type="button" onClick={() => { const definition = definitions.find((item) => item.id === editingId); if (definition) void remove(definition) }} disabled={busy} aria-label="Xoa dinh nghia" title="Xoa dinh nghia" className="rounded-lg border border-red-500/20 p-2 text-red-500"><Trash2 size={15} /></button>}</div><div className="flex gap-2"><button type="button" onClick={closeModal} className="inline-flex items-center gap-2 rounded-lg border border-border/60 px-4 py-2.5 text-sm"><X size={16} />Huy</button><button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Save size={16} />{busy ? 'Dang luu...' : 'Luu dinh nghia'}</button></div></div></form> : <p className="text-sm text-foreground-muted">Ban chi co quyen xem dinh nghia AI.</p>}</div></div>}
  </section>
}
