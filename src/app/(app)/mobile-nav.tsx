'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { navFor } from '@/lib/nav'

export function MobileNav({ sections, name, children }: { sections: ReturnType<typeof navFor>; name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const first = sections.flatMap((s) => s.items).slice(0, 4)
  return (
    <div className="md:hidden print:hidden">
      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-16 top-0 z-10 overflow-y-auto bg-sidebar p-4 text-sidebar-foreground">
          <p className="mb-4 font-medium">{name}</p>
          {sections.map((s) => (
            <div key={s.section} className="mb-4">
              <p className="mb-1 text-xs uppercase tracking-wider text-emerald-300/70">{s.section}</p>
              {s.items.map((i) => (
                <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center">{i.label}</Link>
              ))}
            </div>
          ))}
          {children}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex h-16 border-t bg-white">
        {first.map((i) => (
          <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center justify-center px-1 text-center text-[11px] font-medium text-primary">{i.label}</Link>
        ))}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-menu" className="flex-1 text-[11px] font-medium text-primary">{open ? 'Close' : 'Menu'}</button>
      </nav>
    </div>
  )
}
