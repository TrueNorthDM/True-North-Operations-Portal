import { describe, it, expect } from 'vitest'
import { renderInvoiceReturned } from './invoice-returned'

// "Your invoice was sent back" (owner, 1 December 2026: by email too, not the bell only).

const base = {
  number: 'INV-2026-004', month: 'November 2026', by: 'Arnaldo Oliveira',
  reason: 'The $40.65 registration goes as a reimbursement. Send the invoice again with your hours only.',
  url: 'https://truenorthportal.online/clocky-hours/invoices/4', origin: 'https://truenorthportal.online',
}

describe('renderInvoiceReturned', () => {
  it('says who sent it back and why, word for word, with one button to the invoice', () => {
    const m = renderInvoiceReturned(base)
    expect(m.subject).toBe('Your November 2026 invoice was sent back (INV-2026-004)')
    expect(m.html).toContain('Your invoice was sent back</h1>')
    expect(m.html).toContain('Arnaldo Oliveira sent your November 2026 invoice INV-2026-004 back to you, with this reason:')
    expect(m.html).toContain('The $40.65 registration goes as a reimbursement.')
    expect(m.html).toContain('>Open the invoice</a>')
    expect(m.html).toContain('href="https://truenorthportal.online/clocky-hours/invoices/4"')
    expect(m.text).toContain(base.url)
    expect(m.text).toContain(base.reason)
  })

  it('escapes the reason, leaves no placeholders, and uses no dashes as punctuation', () => {
    const m = renderInvoiceReturned({ ...base, reason: '<script>x</script> fix it' })
    expect(m.html).not.toContain('<script>x</script>')
    expect(m.html).not.toMatch(/\{\{|\$\{/)
    expect(m.html + m.text + m.subject).not.toMatch(/[—–]/)
  })
})
