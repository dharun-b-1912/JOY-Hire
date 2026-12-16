import { ActionForm } from '@/components/action-form'
import { Person } from '@/app/(app)/talent-pool/person'
import { addFromPool } from '@/app/(app)/talent-pool/actions'
import { all } from '@/lib/all'
import { createClient } from '@/lib/supabase/server'
import { matchVacancy, type PoolRow } from '@/lib/talent'

type Vacancy = { id: string; designation: string; job_category: string | null; description: string | null; qualification: string | null; salary_max: number | null }

export async function Fits({ vacancy, canEdit }: { vacancy: Vacancy; canEdit: boolean }) {
  const db = await createClient()
  const fits = matchVacancy(vacancy, await all<PoolRow>((from, to) => db.rpc('talent_pool', { p_vacancy: vacancy.id }).range(from, to)))
  return (
    <details className="max-w-xl" open={fits.length > 0}>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">People who fit <span className="font-normal text-muted-foreground">({fits.length})</span></summary>
      {fits.length === 0 && <p className="text-sm text-muted-foreground">Nobody in the talent pool has a matching role or skill yet.</p>}
      <ul className="space-y-2">
        {fits.slice(0, 20).map((m) => (
          <Person key={m.id} row={m} detail={m.reasons.join(' · ')} canHold={false}>
            {canEdit && <ActionForm action={addFromPool.bind(null, vacancy.id, m.id)} submit="Add to vacancy" variant="outline" className="space-y-2 pt-1">{null}</ActionForm>}
          </Person>
        ))}
      </ul>
    </details>
  )
}
