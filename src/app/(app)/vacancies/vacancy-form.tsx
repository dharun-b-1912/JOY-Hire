'use client'
import { useState } from 'react'
import { ActionForm } from '@/components/action-form'
import { input, label, type Result } from '@/lib/form'
import { keepCurrent } from './keep-current'
import { priorities, statuses } from './labels'

type Option = { id: string; name: string; is_active: boolean }
type Values = Record<string, string | number | null>

export function VacancyForm({ action, clients, branches, recruiters, value, submit }: {
  action: (prev: Result, form: FormData) => Promise<Result>
  clients: Option[]
  branches: (Option & { client_id: string })[]
  recruiters: Option[]
  value?: Values
  submit: string
}) {
  const [client, setClient] = useState(String(value?.client_id ?? ''))
  const d = (k: string) => value?.[k] ?? ''
  const saved = (k: string) => (value?.[k] ? String(value[k]) : null)
  const branchOptions = keepCurrent(branches.filter((b) => b.client_id === client), client === saved('client_id') ? saved('branch_id') : null)
  const field = (name: string, title: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={label}>{title}<input className={input} name={name} defaultValue={d(name)} {...props} /></label>
  )
  return (
    <ActionForm action={action} submit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Client
          <select className={input} name="client_id" value={client} onChange={(e) => setClient(e.target.value)} required>
            <option value="">Choose a client</option>
            {keepCurrent(clients, saved('client_id')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className={label}>Branch (optional)
          <select className={input} name="branch_id" key={client} defaultValue={d('branch_id')}>
            <option value="">Any branch</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        {field('department', 'Department', { required: true })}
        {field('designation', 'Designation', { required: true })}
        {field('headcount', 'Number of positions', { type: 'number', min: 1, required: true })}
        {field('job_category', 'Job category', { placeholder: 'e.g. Skilled' })}
        {field('qualification', 'Qualification')}
        {field('experience', 'Experience', { placeholder: 'e.g. 1–3 years' })}
        {field('salary_min', 'Monthly salary from (₹)', { type: 'number', min: 0, step: 'any' })}
        {field('salary_max', 'Monthly salary to (₹)', { type: 'number', min: 0, step: 'any' })}
        {field('annual_ctc', 'Annual CTC (₹)', { type: 'number', min: 0, step: 'any' })}
        {field('joining_deadline', 'Join by', { type: 'date' })}
        <label className={label}>Recruiter
          <select className={input} name="recruiter_id" defaultValue={d('recruiter_id')}>
            <option value="">Not assigned</option>
            {keepCurrent(recruiters, saved('recruiter_id')).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className={label}>Priority
          <select className={input} name="priority" defaultValue={d('priority') || 'normal'}>
            {Object.entries(priorities).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className={label}>Status
          <select className={input} name="status" defaultValue={d('status') || 'open'}>
            {Object.entries(statuses).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className={label}>Job description
        <textarea className={`${input} h-28 py-2`} name="description" defaultValue={d('description')} />
      </label>
    </ActionForm>
  )
}
