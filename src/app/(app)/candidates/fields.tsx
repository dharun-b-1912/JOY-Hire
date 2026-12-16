import { input, label } from '@/lib/form'

export const sources: Record<string, string> = { direct: 'Direct', portal: 'Job portal', referral: 'Referral', college: 'College', agent: 'Agent', social: 'Social media', walk_in: 'Walk-in' }

type Values = Record<string, unknown>

export function CandidateFields({ value }: { value?: Values }) {
  const d = (k: string) => {
    const v = value?.[k]
    return Array.isArray(v) ? v.join(', ') : ((v as string | number | null) ?? '')
  }
  const f = (name: string, title: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={label}>{title}<input className={input} name={name} defaultValue={d(name)} {...props} /></label>
  )
  const section = (title: string, children: React.ReactNode) => (
    <fieldset className="space-y-4">
      <legend className="mb-2 text-sm font-semibold text-primary">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  )
  return (
    <div className="space-y-6">
      {section('Personal', <>
        {f('full_name', 'Full name', { required: true })}
        {f('mobile', 'Mobile', { type: 'tel', required: true })}
        {f('alt_mobile', 'Alternate mobile', { type: 'tel' })}
        {f('email', 'Email', { type: 'email' })}
        {f('dob', 'Date of birth', { type: 'date' })}
        <label className={label}>Gender
          <select className={input} name="gender" defaultValue={d('gender')}>
            <option value="">Not recorded</option><option>Female</option><option>Male</option><option>Other</option>
          </select>
        </label>
        {f('current_address', 'Current address')}
        {f('permanent_address', 'Permanent address')}
        {f('district', 'District')}
        {f('state', 'State')}
        {f('pincode', 'Pincode', { inputMode: 'numeric' })}
        {f('preferred_location', 'Preferred job location')}
        {f('emergency_contact', 'Emergency contact')}
      </>)}
      {section('Education', <>
        {f('qualification', 'Highest qualification')}
        {f('specialization', 'Course or specialisation')}
        {f('institution', 'Institution')}
        {f('passing_year', 'Passing year', { type: 'number', min: 1950, max: 2100 })}
        {f('certifications', 'Certifications')}
        {f('skills', 'Skills (separate with commas)')}
        {f('languages', 'Languages (separate with commas)')}
      </>)}
      {section('Employment', <>
        <label className={label}>Experience level
          <select className={input} name="is_fresher" defaultValue={String(value?.is_fresher ?? true)}>
            <option value="true">Fresher</option><option value="false">Experienced</option>
          </select>
        </label>
        {f('experience_months', 'Total experience (months)', { type: 'number', min: 0 })}
        {f('previous_employer', 'Previous employer')}
        {f('previous_designation', 'Previous designation')}
        {f('current_salary', 'Current monthly salary (₹)', { type: 'number', min: 0, step: 'any' })}
        {f('expected_salary', 'Expected monthly salary (₹)', { type: 'number', min: 0, step: 'any' })}
        {f('notice_days', 'Notice period (days)', { type: 'number', min: 0 })}
        {f('preferred_designation', 'Preferred designation')}
      </>)}
      {section('Source', <>
        <label className={label}>How did they reach us?
          <select className={input} name="source" defaultValue={d('source')}>
            <option value="">Not recorded</option>
            {Object.entries(sources).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </>)}
    </div>
  )
}
