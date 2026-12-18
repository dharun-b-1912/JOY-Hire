const things: Record<string, string> = {
  clients: 'a client', vacancies: 'a vacancy', candidates: 'a candidate', applications: 'an application', interviews: 'an interview',
  placements: 'a placement', placement_exits: 'an exit', follow_ups: 'a follow-up', replacement_cases: 'a replacement case',
  kyc_documents: 'a KYC document', call_leads: 'a person to call', calls: 'a call', client_responses: 'a client answer',
}

/** One audit entry in plain words. */
export function describeActivity(a: { table_name: string; action: string; was: string | null; status: string | null }) {
  const thing = things[a.table_name] ?? a.table_name
  const status = a.status?.replaceAll('_', ' ')
  if (a.table_name === 'calls') return status ? `Logged a call: ${status}` : 'Logged a call'
  if (a.action === 'INSERT') return `Added ${thing}`
  if (a.action === 'DELETE') return `Removed ${thing}`
  return status && a.status !== a.was ? `Moved ${thing} to ${status}` : `Updated ${thing}`
}

/** "1, 7, 30" as sorted day numbers, or null if anything in it is not a day from 1 up. */
export function parseDays(text: string) {
  const parts = text.split(/[,\s]+/).filter(Boolean)
  const days = [...new Set(parts.map(Number))].sort((a, b) => a - b)
  return days.length && days.length <= 30 && days.every((d) => Number.isInteger(d) && d > 0 && d <= 3650) ? days : null
}
