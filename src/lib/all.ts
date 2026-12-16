// The API returns at most 1,000 rows a request; a silently short export would be worse than a slow one.
export async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (;;) {
    const { data, error } = await page(out.length, out.length + 999)
    if (error) throw new Error(error.message)
    const rows = data as T[]
    if (rows.length === 0) return out
    out.push(...rows)
  }
}
