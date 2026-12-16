export const invoiceStatus: Record<string, string> = { unpaid: 'Unpaid', part_paid: 'Part paid', paid: 'Paid', overdue: 'Overdue', credited: 'Credited' }
export const settlements: Record<string, string> = { reduce_due: 'Reduce what the client owes', adjust_future: 'Adjust against future invoices', refund: 'Refunded to the client' }
export const billingErrors: Record<string, string> = {
  'not billable': 'One of those placements cannot be invoiced now. It may already be on an invoice, or the person has left. Refresh and try again.',
  'billing details missing': 'Add your company’s billing details under Settings first.',
  'client gstin missing': 'This client has no GSTIN. Add it on the client’s page, or set GST to 0.',
  'more than outstanding': 'That is more than the client still owes on this invoice.',
  'more than invoiced': 'That is more than was invoiced for this person, after earlier credit notes.',
  'invoice not paid': 'This invoice is not fully paid yet. Choose “Reduce what the client owes” instead.',
  'gst not applicable': 'This client’s terms say no GST for these placements. Set GST to 0.',
  'mixed gst terms': 'Some of these placements are billed with GST and some without. Put them on separate invoices.',
  'already recorded': 'That payment was already recorded.',
}
