import { expect, test } from 'vitest'
import { inr } from '@/lib/money'

test.each([
  [360000, '₹3,60,000'],
  [-29988, '-₹29,988'],
  ['29988.00', '₹29,988'],
  [1234.5, '₹1,234.50'],
  [0, '₹0'],
])('inr(%s) is %s', (amount, shown) => expect(inr(amount)).toBe(shown))
