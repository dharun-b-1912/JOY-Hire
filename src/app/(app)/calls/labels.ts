export const outcomes: Record<string, string> = {
  interested: 'Interested', interview_scheduled: 'Interview scheduled', callback: 'Call back later', no_answer: 'No answer',
  offer_accepted: 'Offer accepted', joined: 'Joined', not_interested: 'Not interested', offer_declined: 'Offer declined',
  wrong_number: 'Wrong number', do_not_contact: 'Do not contact',
}
export const statuses: Record<string, string> = { new: 'New', ...outcomes }
export const rounds = ['1. Screening call', '2. Interview scheduling', '3. Interview feedback', '4. Offer and documents', '5. Joining confirmation']
export const modes: Record<string, string> = { phone: 'Phone', exotel: 'Exotel', whatsapp: 'WhatsApp call', other: 'Other' }
export const checks: Record<string, string> = {
  intro: 'Clear introduction', job: 'Correct job details', professional: 'Professional communication',
  screening: 'Relevant screening questions', remarks: 'Accurate remarks and next step',
}
export const verdicts: Record<string, string> = { pass: 'Pass', coaching: 'Coaching needed', escalated: 'Escalated' }

export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** For the value of a datetime-local input, in India time. */
export const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16) : '')
