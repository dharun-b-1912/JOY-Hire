import { expect, test } from 'vitest'
import writeXlsxFile from 'write-excel-file/node'
import { toSheet } from '@/lib/xlsx'

test('numbers stay numbers, text stays text, and the file is a real workbook', async () => {
  const sheet = toSheet(['Name', 'Fee'], [['=1+1', 29988], [null, undefined]])
  expect(sheet[1]).toEqual([{ value: '=1+1', type: String }, { value: 29988, type: Number }])
  expect(sheet[2]).toEqual([null, null])
  const file = await writeXlsxFile(sheet).toBuffer()
  expect(file.subarray(0, 2).toString()).toBe('PK')
})
