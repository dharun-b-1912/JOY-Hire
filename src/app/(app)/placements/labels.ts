export const statusLabels: Record<string, string> = {
  pending_approval: 'Waiting for approval',
  live: 'Under guarantee',
  completed: 'Completed',
  left_early: 'Left early',
  rejected: 'Joining rejected',
}

export const placementErrors: Record<string, string> = {
  'already decided': 'This has already been decided. Refresh the page.',
  'vacancy full': 'Every position in this vacancy is already filled. Increase the number of positions on the vacancy first.',
  'no terms': 'This client has no fee terms covering the joining date. Add them on the client’s page first.',
  'not joining pending': 'This candidate is no longer at Joining pending in the vacancy.',
  'not live': 'This placement is no longer under guarantee. Refresh the page.',
  'period not over': 'The retention period is not over yet. Completion can be confirmed from the day after it ends.',
  'evidence required': 'Attach the client’s email or letter confirming this.',
  'remarks are required': 'Add a note saying why.',
  'invalid joining details': 'The joining date cannot be in the future, and the CTC must be more than zero.',
}
