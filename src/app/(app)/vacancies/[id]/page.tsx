import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { saveVacancy } from '../actions'
import { statuses } from '../labels'
import { vacancyOptions } from '../options'
import { VacancyForm } from '../vacancy-form'
import { Board } from './pipeline/board'
import { Fits } from './pipeline/fits'

export default async function VacancyPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { id } = await params
  const db = await createClient()
  const { data: v } = await db.from('vacancies').select('*, clients(name)').eq('id', id).maybeSingle()
  if (!v) notFound()
  const { clients: client, ...value } = v
  const canEdit = ['super_admin', 'hr_manager'].includes(me.role)
  // A closed vacancy still takes candidates while a free replacement is owed on it.
  const owed = await (await createClient()).from('replacement_cases').select('id', { count: 'exact', head: true }).eq('vacancy_id', id).eq('status', 'open')

  return (
    <div className="space-y-6">
      <div>
        <Link href="/vacancies" className="text-sm text-primary underline">All vacancies</Link>
        <h1 className="mt-1 text-2xl font-semibold">{v.designation}</h1>
        <p className="text-sm text-muted-foreground">{v.code} · {client?.name} · {v.department} · {v.headcount} positions · {statuses[v.status]}</p>
      </div>
      {!canEdit && v.description && <p className="whitespace-pre-wrap text-sm">{v.description}</p>}
      {canEdit && (
        <details className={card}>
          <summary className="min-h-8 cursor-pointer font-medium">Edit vacancy</summary>
          <div className="mt-4">
            <VacancyForm key={JSON.stringify(value)} action={saveVacancy.bind(null, id)} value={value} submit="Save vacancy" {...await vacancyOptions()} />
          </div>
        </details>
      )}
      {me.role !== 'accounts' && (v.status === 'open' || !!owed.count) && <Fits vacancy={v} canEdit={me.role !== 'management'} />}
      {me.role !== 'accounts' && <Board vacancy={id} open={v.status === 'open' || !!owed.count} canEdit={me.role !== 'management'} />}
    </div>
  )
}
