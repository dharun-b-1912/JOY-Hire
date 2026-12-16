'use client'
import { useState } from 'react'
import { openDocument } from './actions'

export function OpenButton({ id }: { id: string }) {
  const [state, setState] = useState<{ url?: string; error?: string; busy?: boolean }>({})
  // Two steps (get the link, then tap it) so popup blockers don't swallow the file.
  return (
    <div className="text-sm">
      {state.url ? (
        <a className="inline-flex min-h-11 items-center text-primary underline" href={state.url} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => setState({}))}>View file (link works for 1 minute)</a>
      ) : (
        <button type="button" className="min-h-11 text-primary underline" disabled={state.busy} onClick={async () => {
          setState({ busy: true })
          setState(await openDocument(id))
        }}>{state.busy ? 'Opening…' : 'Open'}</button>
      )}
      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
    </div>
  )
}
