export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-emerald-950 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <p className="mb-6 text-sm font-semibold tracking-widest text-primary">JOY HIRE</p>
        {children}
      </div>
    </main>
  )
}
