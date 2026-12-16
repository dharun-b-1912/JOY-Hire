import { expect, test } from 'vitest'
import { canIssueLink } from '../../supabase/functions/invite-user/decide'

test('someone new gets a link', () => expect(canIssueLink(false, null)).toBe(true))
test('invited but never accepted: a fresh link is issued', () => expect(canIssueLink(true, null)).toBe(true))
test('already accepted: no link', () => expect(canIssueLink(true, '2026-12-16T00:00:00Z')).toBe(false))
