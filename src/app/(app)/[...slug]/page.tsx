import { notFound, redirect } from 'next/navigation'
import { requireProfile, requireRole } from '@/lib/auth'
import { nav } from '@/lib/nav'

// Placeholder for every menu entry. Later phases add real routes, which take precedence.
export default async function ComingSoon({ params }: { params: Promise<{ slug: string[] }> }) {
  const href = '/' + (await params).slug.join('/')
  const item = nav.flatMap((s) => s.items).find((i) => i.href === href)
  if (!item) notFound()
  if (href === '/dashboard' && (await requireProfile()).role === 'client_hr') redirect('/portal/placements')
  await requireRole(...item.roles)
  return (
    <div>
      <h1 className="text-2xl font-semibold">{item.label}</h1>
      <p className="mt-2 text-sm text-muted-foreground">This screen is coming in a later phase.</p>
    </div>
  )
}
