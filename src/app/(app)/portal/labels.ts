export type PortalPlacement = {
  id: string; code: string; employee_name: string; employee_code: string | null
  designation: string; department: string | null; branch: string | null
  joining_date: string; end_date: string; status: string; last_working_date: string | null
}

export const portalStatus: Record<string, string> = {
  pending_approval: 'Joining being confirmed',
  live: 'Under guarantee',
  completed: 'Guarantee completed',
  left_early: 'Left',
}

export const answerLabels: Record<string, string> = {
  joined: 'They joined',
  still_working: 'They are still working',
  left: 'They have left',
  completed: 'They completed the guarantee period',
  replacement_requested: 'We need a replacement',
}
