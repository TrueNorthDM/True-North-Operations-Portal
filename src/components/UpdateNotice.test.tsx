import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { UpdateNotice } from './UpdateNotice'
import { STALE_EVENT } from '@/lib/ui/action-error'

const serverRuns = (id: string) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id }), { status: 200 }))
const comeBack = async () => { await act(async () => { window.dispatchEvent(new Event('focus')); await Promise.resolve(); await Promise.resolve() }) }

describe('UpdateNotice (Lana and owner, 10 December 2026)', () => {
  afterEach(() => vi.restoreAllMocks())
  it('stays hidden while the page is the version the server runs', async () => {
    serverRuns('b1')
    render(<UpdateNotice build="b1" />)
    await comeBack()
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('asks for a reload once a new version is out, with the red Reload button', async () => {
    serverRuns('b2')
    render(<UpdateNotice build="b1" />)
    await comeBack()
    expect(await screen.findByText('The portal has been updated.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' }).className).toContain('bg-[#c8323d]')
  })
  it('shows at once when a click failed because the page is old', async () => {
    render(<UpdateNotice build="b1" />)
    act(() => { window.dispatchEvent(new Event(STALE_EVENT)) })
    expect(screen.getByRole('alert')).toHaveTextContent('Please reload to continue.')
  })
})
