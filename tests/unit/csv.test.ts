import { expect, test } from 'vitest'
import { toCsv } from '@/lib/csv'

const body = (v: unknown) => toCsv(['H'], [[v]]).split('\r\n')[1]

test.each([
  ['plain', 'Asha', 'Asha'],
  ['comma', 'Hosur, TN', '"Hosur, TN"'],
  ['quote', 'the "best"', '"the ""best"""'],
  ['newline', 'one\ntwo', '"one\ntwo"'],
  ['empty', null, ''],
  ['formula', '=1+1', "'=1+1"],
  ['plus', '+cmd', "'+cmd"],
  ['at', '@SUM(A1)', "'@SUM(A1)"],
  ['minus text', '-2+3', "'-2+3"],
  ['tab', '\t=1', "'\t=1"],
  ['negative number stays a number', -29988, '-29988'],
])('%s', (_, value, expected) => {
  expect(body(value)).toBe(expected)
})

test('starts with a byte-order mark so Excel reads Indian names', () => {
  expect(toCsv(['Name'], [['முருகன்']])).toBe('\uFEFFName\r\nமுருகன்\r\n')
})
