import Link from 'next/link'
import { signOut } from '@/lib/actions'
import { requireProfile } from '@/lib/auth'
import { navFor } from '@/lib/nav'
import { roleLabels } from '@/lib/roles'
import { MobileNav } from './mobile-nav'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile()
  const sections = navFor(profile.role)
  return (
    <div className="min-h-svh md:flex">
      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar p-4 text-sidebar-foreground md:flex print:!hidden">
        <p className="mb-6 px-3 text-sm font-semibold tracking-widest">JOY HIRE</p>
        <nav className="flex-1 space-y-5 overflow-y-auto">
          {sections.map((s) => (
            <div key={s.section}>
              <p className="mb-1 px-3 text-xs uppercase tracking-wider text-emerald-300/70">{s.section}</p>
              {s.items.map((i) => (
                <Link key={i.href} href={i.href} className="block rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent">{i.label}</Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-4 border-t border-sidebar-border px-3 pt-4 text-sm">
          <p className="font-medium">{profile.fullName}</p>
          <p className="text-emerald-300/70">{roleLabels[profile.role]}</p>
          <form action={signOut}><button className="mt-2 underline">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 pb-24 md:p-8">{children}</main>
      <MobileNav sections={sections} name={profile.fullName}>
        <form action={signOut}><button className="min-h-11 underline">Sign out</button></form>
      </MobileNav>
    </div>
  )
}
