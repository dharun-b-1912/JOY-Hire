/** Rupees with Indian grouping. Paise are shown only when there are any. */
export function inr(amount: string | number): string {
  const n = Number(amount)
  return n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
}
