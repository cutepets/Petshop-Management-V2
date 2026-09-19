'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Send, Settings, X } from 'lucide-react'
import Link from 'next/link'
import { aiApi, type AiCredential, type AiMessage } from '@/lib/api/ai.api'

const initialMessages: AiMessage[] = [{
  role: 'assistant',
  content: 'Xin chào. Tôi có thể hỗ trợ phân tích dữ liệu petshop trong phạm vi quyền của bạn.',
}]

export function AiChatWidget() {
  const [credential, setCredential] = useState<AiCredential | null>(null)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<AiMessage[]>(initialMessages)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    const load = () => aiApi.listCredentials().then((items) => {
      if (!active) return
      const working = items.find((item) => item.enabled && item.lastValidatedAt)
      setCredential(working ?? null)
    }).catch(() => {
      // Keep an already working widget visible during a transient refresh failure.
    })
    const refresh = () => { void load() }
    void load()
    window.addEventListener('ai-credentials-changed', refresh)
    const interval = window.setInterval(refresh, 5000)
    return () => {
      active = false
      window.removeEventListener('ai-credentials-changed', refresh)
      window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open, busy])

  const send = async (event: FormEvent) => {
    event.preventDefault()
    const content = draft.trim()
    if (!content || busy || !credential) return
    const next = [...messages, { role: 'user' as const, content }]
    setMessages(next)
    setDraft('')
    setBusy(true)
    setError(null)
    try {
      const response = await aiApi.chat({ provider: credential.provider, model: credential.model ?? 'default', messages: next })
      setMessages([...next, { role: 'assistant', content: response.response.content }])
    } catch (cause) {
      const responseData = (cause as { response?: { data?: { message?: string | string[] } } })?.response?.data
      const responseMessage = Array.isArray(responseData?.message) ? responseData.message.join(', ') : responseData?.message
      setError(responseMessage || (cause instanceof Error ? cause.message : 'Không thể kết nối AI.'))
    } finally {
      setBusy(false)
    }
  }

  if (!credential) return null

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open ? (
        <section className="flex h-[min(600px,calc(100vh-110px))] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-border/70 bg-background-secondary shadow-2xl shadow-black/20">
          <header className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-primary-500/10 p-2 text-primary-500"><Bot size={17} /></div>
              <div><h2 className="text-sm font-bold text-foreground-base">Chat với AI</h2><p className="text-[11px] text-foreground-muted">{credential.provider}</p></div>
            </div>
            <div className="flex items-center gap-1">
              <Link href="/settings" aria-label="Mở cài đặt AI" className="rounded-lg p-2 text-foreground-muted hover:bg-black/5 hover:text-foreground-base"><Settings size={16} /></Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Đóng chat AI" className="rounded-lg p-2 text-foreground-muted hover:bg-black/5 hover:text-foreground-base"><X size={17} /></button>
            </div>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((message, index) => <div key={`${message.role}-${index}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[86%] rounded-xl px-3 py-2 text-sm leading-5 ${message.role === 'user' ? 'bg-primary-500 text-white' : 'border border-border/60 bg-background-base text-foreground-base'}`}>{message.content}</div></div>)}
            {busy && <div className="flex items-center gap-2 text-xs text-foreground-muted"><Loader2 size={14} className="animate-spin" /> Đang xử lý...</div>}
            {error && <p className="rounded-lg border border-red-500/20 bg-red-500/5 p-2 text-xs text-red-500">{error}</p>}
            <div ref={endRef} />
          </div>
          <form onSubmit={send} className="border-t border-border/60 p-3"><div className="flex items-end gap-2 rounded-xl border border-border/60 bg-background-base p-2"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} rows={2} placeholder="Hỏi AI..." className="min-h-10 flex-1 resize-none bg-transparent px-1 py-1 text-sm text-foreground-base outline-none" /><button type="submit" disabled={busy || !draft.trim()} aria-label="Gửi câu hỏi" className="rounded-lg bg-primary-500 p-2.5 text-white disabled:opacity-40"><Send size={16} /></button></div></form>
        </section>
      ) : null}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? 'Đóng chat AI' : 'Mở chat AI'} className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-500 text-white shadow-lg shadow-primary-500/30 transition-transform hover:scale-105"><Bot size={24} /></button>
    </div>
  )
}
