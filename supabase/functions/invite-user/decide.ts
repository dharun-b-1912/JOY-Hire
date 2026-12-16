/** A link may be issued to someone new, or re-issued to someone who never accepted. */
export const canIssueLink = (hasProfile: boolean, emailConfirmedAt: string | null | undefined) =>
  !hasProfile || !emailConfirmedAt

/** Only undo an auth user this very request created, never an older account. */
export const shouldRollbackUser = (createdAt: string, now: Date) =>
  now.getTime() - new Date(createdAt).getTime() < 60_000
