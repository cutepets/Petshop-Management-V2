'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock3,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useAuthorization } from '@/hooks/useAuthorization';
import { aiApi, type AiChatResult, type AiMessage, type AiTool } from '@/lib/api/ai.api';

const starterMessages: AiMessage[] = [
  {
    role: 'assistant',
    content:
      'Xin chào. Tôi có thể phân tích dữ liệu petshop và chạy các kiểm tra chỉ đọc trong phạm vi quyền của bạn.',
  },
];

export default function AssistantPage() {
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const [messages, setMessages] = useState<AiMessage[]>(starterMessages);
  const [tools, setTools] = useState<AiTool[]>([]);
  const [provider, setProvider] = useState('mock');
  const [model, setModel] = useState('default');
  const [definitionId, setDefinitionId] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [draft, setDraft] = useState('');
  const [run, setRun] = useState<AiChatResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const canUse = hasAnyPermission(['ai.use']);

  useEffect(() => {
    aiApi
      .listTools()
      .then(setTools)
      .catch(() => undefined);
    aiApi
      .listAvailableDefinitions()
      .then((definitions) => setDefinitionId(definitions[0]?.id ?? ''))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setDraft('');
    setBusy(true);
    setError(null);
    try {
      let streamedContent = '';
      const result = await aiApi.streamChat(
        {
          provider,
          model,
          ...(definitionId ? { definitionId } : {}),
          ...(conversationId ? { conversationId } : {}),
          messages: next,
        },
        (delta) => {
          streamedContent += delta;
          setMessages([...next, { role: 'assistant', content: streamedContent }]);
        },
      );
      setRun(result);
      setConversationId(result.conversationId);
      setMessages([...next, { role: 'assistant', content: result.response.content }]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Không thể kết nối AI. Kiểm tra provider và thử lại.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (authLoading)
    return <div className="p-8 text-sm text-foreground-muted">Đang kiểm tra quyền truy cập...</div>;
  if (!canUse)
    return (
      <div className="p-8 text-sm text-foreground-muted">Bạn không có quyền sử dụng trợ lý AI.</div>
    );

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-primary-500">
            <Sparkles size={18} />
            <span className="text-xs font-bold uppercase tracking-[0.18em]">AI workspace</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground-base">Trợ lý vận hành</h1>
          <p className="mt-1 text-sm text-foreground-muted">
            Phân tích dữ liệu qua các công cụ chỉ đọc, có kiểm soát quyền.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-background-secondary px-3 py-2 text-xs text-foreground-muted">
          <ShieldCheck size={15} className="text-emerald-500" /> Không có thao tác ghi
        </div>
      </header>
      <div className="grid min-h-[620px] gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-h-[620px] flex-col overflow-hidden rounded-2xl border border-border/60 bg-background-secondary">
          <div className="flex items-center justify-between border-b border-border/50 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary-500/10 p-2 text-primary-500">
                <Bot size={20} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground-base">Cuộc trò chuyện mới</h2>
                <p className="text-xs text-foreground-muted">
                  Kết quả được lưu thành AI run ở backend
                </p>
              </div>
            </div>
            <span className="text-xs text-foreground-muted">{messages.length - 1} tin nhắn</span>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'bg-primary-500 text-white' : 'border border-border/50 bg-background-base text-foreground-base'}`}
                >
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-60">
                    {message.role === 'user' ? 'Bạn' : 'AI'}
                  </div>
                  {message.content}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-sm text-foreground-muted">
                <Loader2 size={16} className="animate-spin" /> Đang phân tích...
              </div>
            )}
            <div ref={endRef} />
          </div>
          {error && (
            <div className="mx-5 mb-3 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-500">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={send} className="border-t border-border/50 p-4">
            <div className="flex items-end gap-3 rounded-xl border border-border/60 bg-background-base p-2 focus-within:border-primary-500/60">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void send(event);
                  }
                }}
                placeholder="Hỏi về khách hàng, pet, đơn hàng hoặc chẩn đoán..."
                rows={2}
                className="min-h-12 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-foreground-base outline-none placeholder:text-foreground-muted"
              />
              <button
                type="submit"
                disabled={busy || !draft.trim()}
                aria-label="Gửi câu hỏi"
                className="rounded-lg bg-primary-500 p-2.5 text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send size={17} />
              </button>
            </div>
            <p className="mt-2 px-2 text-[11px] text-foreground-muted">
              Enter để gửi, Shift + Enter để xuống dòng. AI không tự thay đổi dữ liệu.
            </p>
          </form>
        </section>
        <aside className="space-y-5">
          <div className="rounded-2xl border border-border/60 bg-background-secondary p-5">
            <h2 className="mb-4 text-sm font-bold text-foreground-base">Phiên làm việc</h2>
            <label className="mb-3 block text-xs font-semibold text-foreground-muted">
              Provider
              <select
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-border/60 bg-background-base px-3 text-sm text-foreground-base outline-none"
              >
                <option value="mock">Mock provider</option>
                <option value="openai">OpenAI</option>
                <option value="gemini">Gemini</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-foreground-muted">
              Model
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-border/60 bg-background-base px-3 text-sm text-foreground-base outline-none"
              />
            </label>
            <a
              href="/settings/ai"
              className="mt-4 block text-xs font-semibold text-primary-500 hover:underline"
            >
              Quản lý provider →
            </a>
          </div>
          <div className="rounded-2xl border border-border/60 bg-background-secondary p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground-base">Tool chỉ đọc</h2>
              <Wrench size={16} className="text-foreground-muted" />
            </div>
            <div className="space-y-2">
              {tools
                .filter((tool) => tool.riskLevel === 'low')
                .slice(0, 6)
                .map((tool) => (
                  <div
                    key={tool.name}
                    className="flex items-center justify-between gap-2 rounded-lg bg-background-base px-3 py-2"
                  >
                    <span className="truncate text-xs text-foreground-secondary">{tool.name}</span>
                    <span className="shrink-0 text-[10px] text-emerald-500">low</span>
                  </div>
                ))}
            </div>
          </div>
          {run && <RunTrace run={run} />}
        </aside>
      </div>
    </div>
  );
}

function RunTrace({ run }: { run: AiChatResult }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-border/60 bg-background-secondary p-5">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-foreground-base">
          <Clock3 size={16} className="text-primary-500" /> Tool trace
        </span>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          {run.toolResults.length === 0 ? (
            <p className="text-xs text-foreground-muted">Provider chưa gọi tool.</p>
          ) : (
            run.toolResults.map((tool) => (
              <div key={tool.requestId} className="border-l-2 border-primary-500/40 pl-3">
                <p className="text-xs font-semibold text-foreground-base">{tool.toolName}</p>
                <p className="mt-1 text-xs text-foreground-muted">
                  {tool.status}: {tool.summary}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
