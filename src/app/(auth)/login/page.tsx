import { signOut } from '@/lib/actions'
import { LoginForm } from './form'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Sign in</h1>
      {error === 'no-access' && (
        <div role="alert" className="mb-4 text-sm text-destructive">
          This account does not have access. Ask your admin.
          <form action={signOut}><button className="mt-1 underline">Sign out</button></form>
        </div>
      )}
      <LoginForm />
      <p className="mt-4 text-center text-sm text-muted-foreground">Forgot your password? Ask your admin for a reset link.</p>
    </>
  )
}
