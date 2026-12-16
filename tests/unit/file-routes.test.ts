import { FunctionsClient } from '@supabase/functions-js'
import { beforeEach, expect, test, vi } from 'vitest'

// What the edge functions send: always octet-stream, because functions-js parses other image types as text.
let type = ''
const functions = new FunctionsClient('http://test.invalid', {
  customFetch: async () => new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Type': type },
  }),
})
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ functions }) }))

const routes = {
  evidence: () => import('@/app/(app)/placements/evidence/[id]/route'),
  kyc: () => import('@/app/(app)/candidates/kyc-file/[id]/route'),
}
beforeEach(() => { type = '' })
for (const [name, load] of Object.entries(routes)) {
  test.each(['image/png', 'image/jpeg', 'application/pdf'])(`${name} file is served as %s`, async (t) => {
    type = t
    const res = await (await load()).GET(new Request('http://test.invalid'), { params: Promise.resolve({ id: 'x' }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe(t)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })
  test(`${name} file of an unexpected type is not rendered inline`, async () => {
    type = 'text/html'
    const res = await (await load()).GET(new Request('http://test.invalid'), { params: Promise.resolve({ id: 'x' }) })
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
  })
}
