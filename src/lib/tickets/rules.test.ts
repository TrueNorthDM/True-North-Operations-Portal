import { describe, it, expect } from 'vitest'
import { changesOf, checkTicket, countTickets, durationLabel, minutesOf, ticketCode, timeByPerson, waitingLabel, type TicketFields, type TicketInput } from './rules'

const TODAY = '2026-12-03'
const base: TicketInput = {
  title: 'Payments tab: Goes on runs into Amount', description: '', type: 'bug', area: 'People', reportedBy: '', assignedTo: '',
  openedOn: '2026-12-02', state: 'open', doneOn: '', hours: '', minutes: '', commit: '', notes: '',
}

describe('the code and the time', () => {
  it('writes TN-NNN, with room past 999', () => {
    expect(ticketCode(1)).toBe('TN-001')
    expect(ticketCode(28)).toBe('TN-028')
    expect(ticketCode(1000)).toBe('TN-1000')
  })
  it('reads hours and minutes, both optional, and refuses the rest', () => {
    expect(minutesOf('', '')).toBeNull()
    expect(minutesOf('1', '30')).toBe(90)
    expect(minutesOf('', '25')).toBe(25)
    expect(minutesOf('2', '')).toBe(120)
    expect(minutesOf('1', '75')).toBeUndefined()
    expect(minutesOf('1.5', '')).toBeUndefined()
    expect(minutesOf('-1', '')).toBeUndefined()
  })
  it('says the time as hours and minutes', () => {
    expect(durationLabel(90)).toBe('1h 30m')
    expect(durationLabel(25)).toBe('0h 25m')
    expect(durationLabel(null)).toBe('')
  })
  it('says how long an open one waits', () => {
    expect(waitingLabel(TODAY, TODAY)).toBe('Today')
    expect(waitingLabel('2026-12-02', TODAY)).toBe('1 day')
    expect(waitingLabel('2026-11-15', TODAY)).toBe('18 days')
  })
})

describe('checkTicket', () => {
  it('needs a title, a type, an area and the day it came up', () => {
    expect(checkTicket({ ...base, title: '  ' }, TODAY)).toEqual({ error: 'Give the ticket a title.' })
    expect(checkTicket({ ...base, type: '' }, TODAY)).toEqual({ error: 'Pick the type.' })
    expect(checkTicket({ ...base, area: 'Somewhere' }, TODAY)).toEqual({ error: 'Pick the area of the portal.' })
    expect(checkTicket({ ...base, openedOn: '' }, TODAY)).toEqual({ error: 'Pick the day it came up.' })
    expect(checkTicket({ ...base, openedOn: '2026-12-04' }, TODAY)).toEqual({ error: 'The day it came up cannot be after today.' })
  })

  it('an open ticket forgets a done day, time and commit typed before', () => {
    const f = checkTicket({ ...base, doneOn: TODAY, hours: '1', commit: 'abc' }, TODAY) as TicketFields
    expect(f.doneOn).toBeNull()
    expect(f.minutes).toBeNull()
    expect(f.commit).toBeNull()
  })

  it('a done ticket needs its day, not before it came up nor after today, and keeps the time', () => {
    expect(checkTicket({ ...base, state: 'done' }, TODAY)).toEqual({ error: 'Pick the day it was done.' })
    expect(checkTicket({ ...base, state: 'done', doneOn: '2026-12-01' }, TODAY)).toEqual({ error: 'It cannot be done before the day it came up.' })
    expect(checkTicket({ ...base, state: 'done', doneOn: '2026-12-05' }, TODAY)).toEqual({ error: 'The day it was done cannot be after today.' })
    expect(checkTicket({ ...base, state: 'done', doneOn: TODAY, hours: '1', minutes: '80' }, TODAY)).toEqual({ error: 'Write the time it took as hours and minutes, like 1 and 30.' })
    const f = checkTicket({ ...base, state: 'done', doneOn: TODAY, hours: '0', minutes: '25', commit: ' 44232beb ' }, TODAY) as TicketFields
    expect(f).toMatchObject({ state: 'done', doneOn: TODAY, minutes: 25, commit: '44232beb' })
  })

  it("won't do also carries its day; the time may be left out", () => {
    expect(checkTicket({ ...base, state: 'wont' }, TODAY)).toEqual({ error: 'Pick the day it was closed.' })
    expect(checkTicket({ ...base, state: 'wont', doneOn: TODAY }, TODAY)).toMatchObject({ state: 'wont', minutes: null })
  })

  it('an unknown state reads as open; empty texts as nothing', () => {
    expect(checkTicket({ ...base, state: 'triage' }, TODAY)).toMatchObject({ state: 'open', description: null, notes: null, reportedBy: null })
  })
})

describe('changesOf', () => {
  const was = checkTicket(base, TODAY) as TicketFields
  const name = (id: string | null) => (id === 'p1' ? 'Tina' : '')
  it('says nothing when nothing changed', () => {
    expect(changesOf(was, { ...was }, name)).toEqual([])
  })
  it('says the state move, without repeating the done day and time that came with it', () => {
    const now = checkTicket({ ...base, state: 'done', doneOn: TODAY, hours: '1' }, TODAY) as TicketFields
    expect(changesOf(was, now, name)).toEqual(['Open to Done'])
  })
  it('names the fields that changed', () => {
    const now = { ...was, title: 'New title', area: 'Home', reportedBy: 'p1' }
    expect(changesOf(was, now, name)).toEqual(['Changed title, area, reported by Tina'])
  })
  it('says who it was assigned to, or that nobody is now', () => {
    expect(changesOf(was, { ...was, assignedTo: 'p1' }, name)).toEqual(['Changed assigned to Tina'])
    expect(changesOf({ ...was, assignedTo: 'p1' }, was, name)).toEqual(['Changed assigned to nobody'])
  })
})

describe('countTickets', () => {
  const rows = [
    { type: 'bug', state: 'open', openedOn: '2026-11-26', doneOn: null, minutes: null },
    { type: 'bug', state: 'open', openedOn: '2026-12-03', doneOn: null, minutes: null },
    { type: 'feature', state: 'progress', openedOn: '2026-11-15', doneOn: null, minutes: null },
    { type: 'bug', state: 'done', openedOn: '2026-12-02', doneOn: '2026-12-02', minutes: 25 },
    { type: 'change', state: 'done', openedOn: '2026-12-01', doneOn: '2026-12-02', minutes: 210 },
    { type: 'change', state: 'done', openedOn: '2026-11-01', doneOn: '2026-11-20', minutes: 60 },
    { type: 'bug', state: 'wont', openedOn: '2026-12-01', doneOn: '2026-12-01', minutes: 10 },
  ]
  it('counts open, in progress, and the month done with its time', () => {
    expect(countTickets(rows, TODAY)).toEqual({
      open: 2, progress: 1, oldestOpen: '2026-11-26', doneThisMonth: 2, doneMix: '1 bug, 1 change', minutesThisMonth: 245,
    })
  })
})

// Who resolves what, and how much time each one spends (owner, 3 December 2026).
describe('timeByPerson', () => {
  it('adds the settled tickets per assignee, most time first, the unassigned under null', () => {
    expect(timeByPerson([
      { assignedTo: 'a', state: 'done', minutes: 60 },
      { assignedTo: 'k', state: 'done', minutes: 90 },
      { assignedTo: 'a', state: 'done', minutes: 45 },
      { assignedTo: 'a', state: 'open', minutes: null },
      { assignedTo: null, state: 'wont', minutes: null },
    ])).toEqual([
      { personId: 'a', minutes: 105, tickets: 2 },
      { personId: 'k', minutes: 90, tickets: 1 },
      { personId: null, minutes: 0, tickets: 1 },
    ])
  })
})
