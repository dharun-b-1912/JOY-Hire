/** A link may be issued to someone new, or re-issued to someone who never accepted. */
export const canIssueLink = (hasProfile: boolean, emailConfirmedAt: string | null | undefined) =>
  !hasProfile || !emailConfirmedAt
