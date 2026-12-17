import { expect, test } from 'vitest'
import { istToIso, parseCsv, parseLeads } from '@/lib/leads'

test('reads columns by their heading, in any order', () => {
  const r = parseLeads([
    ['Mobile Number', ' Candidate  Name ', 'City', 'Position', 'Language', 'Source'],
    ['+91 98765 43210', 'Anita Rao', 'Madurai', 'Sales Officer', 'Tamil', 'Naukri'],
  ])
  expect(r).toEqual({ leads: [{ full_name: 'Anita Rao', mobile: '9876543210', job_role: 'Sales Officer', location: 'Madurai', language: 'Tamil', source: 'Naukri' }], errors: [], duplicates: 0 })
})

test('a phone number stored as a number by Excel is read', () => {
  expect(parseLeads([['Name', 'Phone'], ['A', 9876543210]]).leads[0].mobile).toBe('9876543210')
})

test('bad rows are reported by their row number, blank rows are ignored', () => {
  const r = parseLeads([['Name', 'Phone'], ['', '9876543210'], [null, null], ['B', '12'], ['C', '9876543211']])
  expect(r.leads.map((l) => l.full_name)).toEqual(['C'])
  expect(r.errors).toEqual(['Row 2: the name is missing.', 'Row 4: "12" is not a 10-digit mobile number.'])
})

test('the same number twice in one file is kept once', () => {
  const r = parseLeads([['Name', 'Phone'], ['A', '9876543210'], ['A again', '098765 43210']])
  expect(r.leads).toHaveLength(1)
  expect(r.duplicates).toBe(1)
})

test('a file without Name and Phone headings is refused', () => {
  expect(() => parseLeads([['Anita', '9876543210']])).toThrow('The first row needs a Name column and a Phone column.')
  expect(() => parseLeads([])).toThrow('The first row needs a Name column and a Phone column.')
})

test('CSV with quotes, commas inside a field, CRLF and a BOM', () => {
  expect(parseCsv('﻿Name,Phone,Location\r\n"Rao, Anita",9876543210,"T. Nagar, ""Chennai"""\r\nB,9876543211,')).toEqual([
    ['Name', 'Phone', 'Location'],
    ['Rao, Anita', '9876543210', 'T. Nagar, "Chennai"'],
    ['B', '9876543211', ''],
  ])
})

test('a datetime-local value is read as India time', () => {
  expect(istToIso('2026-12-18T10:30')).toBe('2026-12-18T05:00:00.000Z')
  expect(istToIso('nonsense')).toBeNull()
  expect(istToIso(null)).toBeNull()
})
