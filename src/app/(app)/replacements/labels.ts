export const caseLabels: Record<string, string> = {
  open: 'Replacement needed',
  joined: 'Replacement under guarantee',
  completed: 'Replacement completed',
  not_filled: 'Closed, not filled',
}

export const policyLabels: Record<string, string> = {
  A: 'Replacement is covered until the original end date',
  B: 'Replacement gets a fresh retention period',
  C: 'Replacement serves only the days that were left',
}
