import { InviteForm } from './form'

// The token is only used on submit, so link previews cannot use it up.
export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token_hash?: string }> }) {
  const { token_hash } = await searchParams
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Welcome to JOY Hire</h1>
      {token_hash ? <InviteForm tokenHash={token_hash} /> : <p className="text-sm">This invite link is incomplete. Ask your admin for a new one.</p>}
    </>
  )
}
