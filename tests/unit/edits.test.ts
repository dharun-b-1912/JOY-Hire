import { beforeEach, expect, test, vi } from 'vitest'
import { saveVacancy } from '@/app/(app)/vacancies/actions'
import { updateClientCompany } from '@/app/(app)/clients/actions'
import { keepCurrent } from '@/app/(app)/vacancies/keep-current'

let rows: { id: string }[] = []
// Like PostgREST: an update that matches nothing is not an error unless .single() is asked for.
const query = {
  update: () => query,
  eq: () => query,
  select: () => query,
  single: async () => rows.length
    ? { data: rows[0], error: null }
    : { data: null, error: { code: 'PGRST116', message: 'no rows' } },
  then: (done: (v: unknown) => void) => done({ data: null, error: null }),
}
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => query }) }))

const form = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}
const vacancy = form({ client_id: 'c', department: 'd', designation: 'x', headcount: '1' })
const client = form({ name: 'Acme' })

beforeEach(() => { rows = [] })

test('a vacancy edit that changed nothing does not say Saved', async () => {
  expect(await saveVacancy('v1', null, vacancy)).toEqual({ error: expect.stringContaining('Nothing was saved') })
})
test('a vacancy edit that changed the row says Saved', async () => {
  rows = [{ id: 'v1' }]
  expect(await saveVacancy('v1', null, vacancy)).toEqual({ message: 'Saved.' })
})
test('a client edit that changed nothing does not say Saved', async () => {
  expect(await updateClientCompany('c1', null, client)).toEqual({ error: expect.stringContaining('Nothing was saved') })
})
test('a client edit that changed the row says Saved', async () => {
  rows = [{ id: 'c1' }]
  expect(await updateClientCompany('c1', null, client)).toEqual({ message: 'Saved.' })
})

const options = [
  { id: 'a', name: 'Asha', is_active: true },
  { id: 'b', name: 'Bala', is_active: false },
  { id: 'c', name: 'Chitra', is_active: false },
]
test('inactive options are not offered for a new choice', () => {
  expect(keepCurrent(options, null).map((o) => o.name)).toEqual(['Asha'])
})
test('the inactive option already on the vacancy stays, marked inactive', () => {
  expect(keepCurrent(options, 'b').map((o) => o.name)).toEqual(['Asha', 'Bala (inactive)'])
})
test('a current value that cannot be listed at all is still kept', () => {
  expect(keepCurrent(options, 'gone')).toContainEqual({ id: 'gone', name: 'Current selection (no longer available)' })
})
