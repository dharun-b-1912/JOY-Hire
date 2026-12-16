import { InviteForm } from './form'

// The token is only used on submit, so link previews cannot use it up.
export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash, type = 'invite' } = await searchParams
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">{type === 'recovery' ? 'Reset your password' : 'Welcome to JOY Hire'}</h1>
      {token_hash ? <InviteForm tokenHash={token_hash} type={type} /> : <p className="text-sm">This link is incomplete. Ask your admin for a new one.</p>}
    </>
  )
}
