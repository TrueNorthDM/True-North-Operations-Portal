import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
import { reviewEmails } from './data'

const none = { email_true_north: null, email_goodnews: null, email_coe: null, email_personal: null }

describe('reviewEmails: where the annual review emails go', () => {
  it('the True North address first', () => {
    expect(reviewEmails({ ...none, email_true_north: 'a@tn.com', email_goodnews: 'a@gn.org', email_personal: 'a@gmail.com' })[0]).toBe('a@tn.com')
  })
  it('without True North, the GoodNews address, never the personal one (Saheed, 17 Dec)', () => {
    expect(reviewEmails({ ...none, email_goodnews: 'saheed@gn.org', email_coe: 'saheed@coe.org', email_personal: 'saheed@gmail.com' })[0]).toBe('saheed@gn.org')
  })
  it('then COE, and the personal address only when there is no work one', () => {
    expect(reviewEmails({ ...none, email_coe: 'b@coe.org', email_personal: 'b@gmail.com' })[0]).toBe('b@coe.org')
    expect(reviewEmails({ ...none, email_personal: ' c@gmail.com ' })).toEqual(['c@gmail.com'])
    expect(reviewEmails(none)).toEqual([])
  })
})
