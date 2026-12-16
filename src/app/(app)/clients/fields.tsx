import { input, label } from '@/lib/form'

type Client = { name: string; industry: string | null; gstin: string | null; registration_no: string | null; registered_address: string | null; invoice_on?: string }

export function ClientFields({ client }: { client?: Client }) {
  return (
    <>
      <label className={label}>Company name<input className={input} name="name" defaultValue={client?.name} required /></label>
      <label className={label}>Industry<input className={input} name="industry" defaultValue={client?.industry ?? ''} /></label>
      <label className={label}>GSTIN<input className={input} name="gstin" defaultValue={client?.gstin ?? ''} /></label>
      <label className={label}>Registration number<input className={input} name="registration_no" defaultValue={client?.registration_no ?? ''} /></label>
      <label className={label}>Registered address<input className={input} name="registered_address" defaultValue={client?.registered_address ?? ''} /></label>
      <label className={label}>Invoice this client
        <select className={input} name="invoice_on" defaultValue={client?.invoice_on ?? 'joining'}>
          <option value="joining">As soon as the person has joined</option>
          <option value="completion">Only after the guarantee is completed</option>
        </select>
      </label>
    </>
  )
}
