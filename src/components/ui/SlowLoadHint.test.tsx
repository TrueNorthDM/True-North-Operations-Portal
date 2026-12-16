import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { SlowLoadHint } from './SlowLoadHint'
import { setPageBuild } from '@/lib/ui/page-build'

const reload = vi.fn()
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }

describe('SlowLoadHint (Tina, 15 December 2026)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
    reload.mockReset()
    Object.defineProperty(window, 'location', { value: { ...window.location, reload }, writable: true })
    setPageBuild('b1')
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('says nothing for the first seconds', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'b1' })))
    render(<SlowLoadHint />)
    await tick(5000)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })
  it('reloads on its own when the portal was updated since the page opened', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'b2' })))
    render(<SlowLoadHint />)
    await tick(4500)
    expect(reload).toHaveBeenCalledTimes(1)
  })
  it('offers Reload after 10 seconds when the page is only slow', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ id: 'b1' })))
    render(<SlowLoadHint />)
    await tick(12500)
    expect(screen.getByRole('alert').textContent).toContain('taking longer than usual')
    expect(reload).not.toHaveBeenCalled()
  })
  it('says the portal is restarting while the server does not answer, and reloads when it is back', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'))
    render(<SlowLoadHint />)
    await tick(12500)
    expect(screen.getByRole('alert').textContent).toContain('restarting')
    f.mockImplementation(async () => new Response(JSON.stringify({ id: 'b1' })))
    await tick(3500)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
