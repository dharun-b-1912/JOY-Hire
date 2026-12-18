import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { addBranch, addContact, addTerms, updateClientCompany } from '../actions'
import { ClientFields } from '../fields'
import { ClientFiles } from './files'
import { TermsForm } from './terms-form'

const kinds: Record<string, string> = { hr: 'HR', accounts: 'Accounts', escalation: 'Escalation' }

type Override = { scope: string; match: string; fee_percent: number | null; retention_days: number | null }

export default async function ClientPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { id } = await params
  const canEdit = ['super_admin', 'hr_manager'].includes(me.role)
  const tabs = ['details', 'branches', 'contacts', ...(me.role === 'recruiter' ? [] : ['terms'])]
  const asked = (await searchParams).tab ?? 'details'
  const tab = tabs.includes(asked) ? asked : 'details'

  const db = await createClient()
  const [client, branches, contacts, agreements, house] = await Promise.all([
    db.from('clients').select('*').eq('id', id).maybeSingle(),
    db.from('client_branches').select('id, name, address').eq('client_id', id).order('name'),
    db.from('client_contacts').select('id, kind, name, phone, email').eq('client_id', id).order('name'),
    db.from('client_agreements').select('*, agreement_overrides(scope, match, fee_percent, retention_days)').eq('client_id', id).order('version', { ascending: false }),
    db.from('app_defaults').select('fee_percent, retention_days').maybeSingle(),
  ])
  if (!client.data) notFound()
  const branchName = (v: string) => branches.data?.find((b) => b.id === v)?.name ?? v
  const latest = agreements.data?.[0]

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/clients" className="text-sm text-primary underline">All clients</Link>
        <h1 className="mt-1 text-2xl font-semibold">{client.data.name}</h1>
        <p className="text-sm text-muted-foreground">{client.data.code}</p>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b">
        {tabs.map((t) => (
          <Link key={t} href={`?tab=${t}`} className={`flex min-h-11 items-center px-3 text-sm capitalize ${t === tab ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted-foreground'}`}>{t}</Link>
        ))}
      </nav>

      {tab === 'details' && (canEdit ? (
        <ActionForm action={updateClientCompany.bind(null, id)} submit="Save details">
          <ClientFields client={client.data} />
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={client.data.is_active} className="size-5 accent-emerald-700" />Active client</label>
        </ActionForm>
      ) : (
        <dl className="space-y-3 text-sm">
          {[['Industry', client.data.industry], ['GSTIN', client.data.gstin], ['Registration number', client.data.registration_no], ['Registered address', client.data.registered_address]].map(([k, v]) => (
            <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v || '—'}</dd></div>
          ))}
        </dl>
      ))}

      {tab === 'details' && <ClientFiles db={db} client={id} canEdit={canEdit} />}

      {tab === 'branches' && (
        <div className="space-y-4">
          {branches.data?.length === 0 && <p className="text-sm text-muted-foreground">No branches yet.</p>}
          {branches.data?.map((b) => <div key={b.id} className={card}><p className="font-medium">{b.name}</p>{b.address && <p className="text-sm text-muted-foreground">{b.address}</p>}</div>)}
          {canEdit && (
            <ActionForm action={addBranch.bind(null, id)} submit="Add branch" className={`${card} space-y-3`}>
              <label className={label}>Branch or factory name<input className={input} name="name" required /></label>
              <label className={label}>Address<input className={input} name="address" /></label>
            </ActionForm>
          )}
        </div>
      )}

      {tab === 'contacts' && (
        <div className="space-y-4">
          {contacts.data?.length === 0 && <p className="text-sm text-muted-foreground">No contacts yet.</p>}
          {contacts.data?.map((c) => (
            <div key={c.id} className={card}><p className="font-medium">{c.name} <span className="text-xs font-normal text-muted-foreground">· {kinds[c.kind]}</span></p><p className="text-sm text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(' · ')}</p></div>
          ))}
          {canEdit && (
            <ActionForm action={addContact.bind(null, id)} submit="Add contact" className={`${card} space-y-3`}>
              <label className={label}>Type<select className={input} name="kind">{Object.entries(kinds).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className={label}>Name<input className={input} name="name" required /></label>
              <label className={label}>Phone<input className={input} name="phone" type="tel" /></label>
              <label className={label}>Email<input className={input} name="email" type="email" /></label>
            </ActionForm>
          )}
        </div>
      )}

      {tab === 'terms' && (
        <div className="space-y-6">
          {!latest && <p className="text-sm text-muted-foreground">No terms saved yet.</p>}
          {agreements.data?.map((a) => (
            <div key={a.id} className={card}>
              <p className="font-medium">Version {a.version} <span className="text-xs font-normal text-muted-foreground">from {a.effective_from}{a.effective_to ? ` to ${a.effective_to}` : ''}</span></p>
              <p className="mt-1 text-sm">{Number(a.fee_percent)}% of annual CTC · {a.retention_days} days retention{a.replacement_policy ? ` · Policy ${a.replacement_policy}` : ''}{a.gst_applicable ? ' · GST applies' : ''}</p>
              {a.agreement_overrides.map((o: Override, i: number) => (
                <p key={i} className="mt-1 text-sm text-muted-foreground">{o.scope === 'branch' ? branchName(o.match) : o.match}: {[o.fee_percent != null && `${Number(o.fee_percent)}%`, o.retention_days && `${o.retention_days} days`].filter(Boolean).join(' · ')}</p>
              ))}
            </div>
          ))}
          {canEdit && (
            <section className="space-y-3">
              <h2 className="font-semibold">{latest ? 'New terms' : 'Set the terms'}</h2>
              {latest && <p className="text-xs text-muted-foreground">Earlier versions stay as they are. These apply from the date you choose.</p>}
              <TermsForm
                key={latest?.id ?? 'first'}
                action={addTerms.bind(null, id)}
                branches={branches.data ?? []}
                defaults={{
                  effective_from: today(),
                  fee_percent: String(Number(latest?.fee_percent ?? house.data?.fee_percent ?? 8.33)),
                  retention_days: String(latest?.retention_days ?? house.data?.retention_days ?? 90),
                  replacement_policy: latest?.replacement_policy ?? '',
                  replacement_deadline_days: String(latest?.replacement_deadline_days ?? ''),
                  credit_days: String(latest?.credit_days ?? ''),
                  gst_applicable: latest?.gst_applicable ?? true,
                  overrides: (latest?.agreement_overrides ?? []).map((o: Override) => ({ scope: o.scope, match: o.match, fee_percent: o.fee_percent == null ? '' : String(Number(o.fee_percent)), retention_days: String(o.retention_days ?? '') })),
                }}
              />
            </section>
          )}
        </div>
      )}
    </div>
  )
}
