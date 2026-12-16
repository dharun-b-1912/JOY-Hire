import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const size = 50

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole('super_admin')
  const page = Math.max(1, parseInt((await searchParams).page ?? '1') || 1)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, at, actor, action, table_name, old, new')
    .order('id', { ascending: false })
    .range((page - 1) * size, page * size - 1)
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Audit log</h1>
      {data.length === 0 && <p className="text-sm text-muted-foreground">No entries.</p>}
      <ul className="space-y-2">
        {data.map((row) => (
          <li key={row.id} className="rounded-xl border p-3 text-sm">
            <details>
              <summary>
                {new Date(row.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {row.action} · {row.table_name} · by {row.actor ?? 'system'}
              </summary>
              <pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify({ before: row.old, after: row.new }, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ul>
      <div className="flex gap-4 text-sm text-primary">
        {page > 1 && <Link href={`?page=${page - 1}`}>Newer</Link>}
        {data.length === size && <Link href={`?page=${page + 1}`}>Older</Link>}
      </div>
    </div>
  )
}
