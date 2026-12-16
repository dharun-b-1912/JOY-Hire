import { expect, test } from 'vitest'
import { normalizeMobile } from '@/lib/phone'

test.each(['+91 98765-43210', '098765 43210', '9876543210', '919876543210', '(98765) 43210'])('%s is the same number', (input) => {
  expect(normalizeMobile(input)).toBe('9876543210')
})

test.each(['12345', '', '1234567890', '98765432101234', 'abc'])('"%s" is not a mobile number', (input) => {
  expect(normalizeMobile(input)).toBeNull()
})
