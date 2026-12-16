import { expect, test } from 'vitest'
import { canIssueLink, shouldRollbackUser } from '../../supabase/functions/invite-user/decide'

test('someone new gets a link', () => expect(canIssueLink(false, null)).toBe(true))
test('invited but never accepted: a fresh link is issued', () => expect(canIssueLink(true, null)).toBe(true))
test('already accepted: no link', () => expect(canIssueLink(true, '2026-12-16T00:00:00Z')).toBe(false))

const now = new Date("2026-12-16T12:00:00Z")
test("a user created by this invite is rolled back", () => expect(shouldRollbackUser("2026-12-16T11:59:50Z", now)).toBe(true))
test("an older account is never deleted", () => expect(shouldRollbackUser("2026-12-15T12:00:00Z", now)).toBe(false))
