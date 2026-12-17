import { normalizeMobile } from '@/lib/phone'

export type Lead = { full_name: string; mobile: string; job_role: string | null; location: string | null; language: string | null; source: string | null }

const headings: Record<keyof Lead, string[]> = {
  full_name: ['name', 'candidate name', 'full name'],
  mobile: ['phone', 'mobile', 'mobile number', 'phone number', 'contact number'],
  job_role: ['job role', 'role', 'position', 'job title', 'title'],
  location: ['location', 'city', 'district'],
  language: ['language', 'preferred language'],
  source: ['source', 'lead source'],
}

const cell = (v: unknown) => String(v ?? '').trim()

/** Turns a sheet's rows (first row = headings) into leads. Throws if it is not a lead sheet at all. */
export function parseLeads(rows: unknown[][]) {
  const head = (rows[0] ?? []).map((h) => cell(h).toLowerCase().replace(/\s+/g, ' '))
  const at = Object.fromEntries(Object.entries(headings).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))])) as Record<keyof Lead, number>
  if (at.full_name < 0 || at.mobile < 0) throw new Error('The first row needs a Name column and a Phone column.')
  const leads: Lead[] = [], errors: string[] = [], seen = new Set<string>()
  let duplicates = 0
  rows.slice(1).forEach((row, i) => {
    if (!row.some((v) => cell(v))) return
    const get = (k: keyof Lead) => (at[k] < 0 ? '' : cell(row[at[k]]).slice(0, 200))
    const mobile = normalizeMobile(get('mobile'))
    if (!get('full_name')) return void errors.push(`Row ${i + 2}: the name is missing.`)
    if (!mobile) return void errors.push(`Row ${i + 2}: "${get('mobile')}" is not a 10-digit mobile number.`)
    if (seen.has(mobile)) return void duplicates++
    seen.add(mobile)
    leads.push({ full_name: get('full_name'), mobile, job_role: get('job_role') || null, location: get('location') || null, language: get('language') || null, source: get('source') || null })
  })
  return { leads, errors, duplicates }
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (s[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { rows.push([...row, field]); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field || row.length) rows.push([...row, field])
  return rows
}

/** A datetime-local value, which has no zone, read as India time. */
export function istToIso(local: string | null): string | null {
  if (!local || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local)) return null
  const t = Date.parse(`${local.slice(0, 16)}:00+05:30`)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}
