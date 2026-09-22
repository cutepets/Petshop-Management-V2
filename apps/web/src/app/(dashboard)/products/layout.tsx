'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { label: 'Sản phẩm', href: '/products' },
  { label: 'Dịch vụ', href: '/products/services' },
  { label: 'Combo', href: '/products/combos' },
]

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? ''

  return (
    <div className="flex min-h-full w-full flex-col gap-3">
      <nav aria-label="Danh mục sản phẩm" className="flex shrink-0 gap-5 border-b border-border px-1 text-sm font-medium">
        {TABS.map((tab) => {
          const active = tab.href === '/products'
            ? pathname === '/products' || pathname.startsWith('/products/') && !pathname.startsWith('/products/services') && !pathname.startsWith('/products/combos')
            : pathname.startsWith(tab.href)
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`border-b-2 px-1 pb-2 transition-colors ${active
                ? 'border-primary-500 font-semibold text-primary-500'
                : 'border-transparent text-foreground-muted hover:border-border hover:text-foreground'
              }`}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}
