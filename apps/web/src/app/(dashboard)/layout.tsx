import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { PageTransition } from '@/components/layout/page-transition'
import { GlobalKeyboardShortcuts } from '@/components/layout/global-keyboard-shortcuts'
import { AiChatWidget } from '@/components/ai-chat-widget'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-grid-pattern" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <GlobalKeyboardShortcuts />
      <Sidebar />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <Header />
        <main
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '5px 5px',
            display: 'flex',
            position: 'relative'
          }}
        >
          <PageTransition>
            {children}
          </PageTransition>
        </main>
        <AiChatWidget />
      </div>
    </div>
  )
}
