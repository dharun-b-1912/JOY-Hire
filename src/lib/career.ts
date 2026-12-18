/** Screening figures from a CV's job history. Dates are YYYY-MM-DD; an empty end means still working there. */
export function career(jobs: { start: string; end: string }[], today: string) {
  const month = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
  const spans = jobs
    .filter((j) => j.start)
    .map((j) => ({ from: month(j.start), to: month(j.end || today), current: !j.end }))
    .filter((j) => j.to >= j.from)
    .sort((a, b) => a.from - b.from)
  let months = 0, reach = 0, longestGap = 0, each = 0
  for (const { from, to } of spans) {
    each += to - from + 1
    if (reach) longestGap = Math.max(longestGap, from - reach - 1)
    // Overlapping jobs count once towards total experience.
    months += Math.max(0, to - Math.max(from, reach + 1) + 1)
    reach = Math.max(reach, to)
  }
  const average = spans.length ? Math.round(each / spans.length) : null
  return {
    employers: spans.length, months, average, longestGap,
    current: spans.some((s) => s.current),
    stability: average === null ? 'Fresher' : average >= 24 ? 'Stable' : average >= 12 ? 'Moderate' : 'Frequent changes',
  }
}
