export const steps: Record<string, string> = {
  registered: 'Registered',
  screening_pending: 'Screening pending',
  shortlisted: 'Shortlisted',
  interview_scheduled: 'Interview scheduled',
  interview_completed: 'Interview completed',
  selected: 'Selected',
  offer_released: 'Offer released',
  joining_pending: 'Joining pending',
}
export const outcomes: Record<string, string> = {
  rejected: 'Rejected',
  not_interested: 'Not interested',
  offer_declined: 'Offer declined',
  no_show: 'No show',
}
export const stageLabels = { ...steps, ...outcomes }
