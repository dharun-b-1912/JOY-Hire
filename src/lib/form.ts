export type Result = { error?: string; message?: string; ok?: number; link?: { href: string; label: string } } | null

export const input = 'mt-1 h-11 w-full rounded-lg border bg-white px-3 text-base font-normal'
export const label = 'block text-sm font-medium'
export const card = 'rounded-xl border p-4'

/** A trimmed form value, or null when blank. */
export function text(form: FormData, key: string): string | null {
  const v = String(form.get(key) ?? '').trim()
  return v === '' ? null : v
}

/** Today's calendar date in India, as YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export function friendly(error: { code?: string; message: string }): string {
  if (error.code === '42501') return 'You do not have permission to do that.'
  if (error.code === '23514') return 'One of the values is not allowed. Check the numbers and dates.'
  if (error.code === '23505') return 'That already exists.'
  if (error.code === '23503') return 'One of the selected items no longer exists. Refresh and try again.'
  if (error.code === 'PGRST116') return 'Nothing was saved. This record may have been removed, or you may no longer have permission to edit it. Refresh and try again.'
  return error.message
}
