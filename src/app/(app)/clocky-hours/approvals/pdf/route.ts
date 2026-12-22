/**
 * GET /clocky-hours/approvals/pdf?keys=…&tab=…&scope=…: the Approvals list as a landscape PDF,
 * the one the preview window shows (Tina, 22 December 2026). The print page reads the same
 * rows, by their keys, with the viewer's own access.
 */

import { loadAccess } from '@/lib/access/resolve'
import { sheetPdf } from '@/lib/pdf/sheet-pdf'

export const runtime = 'nodejs'
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  // A file, not a page: a 404 rather than a redirect Home whose HTML would come back as the PDF.
  const access = await loadAccess()
  if (!access.can('clocky-approvals')) return new Response('Approvals are not open to you.', { status: 404, headers: { 'Content-Type': 'text/plain' } })
  const query = new URL(request.url).searchParams
  query.delete('_vs')
  const q = query.toString()
  return sheetPdf(request, `/clocky-hours/approvals/print${q ? `?${q}` : ''}`, () => 'approvals.pdf', { width: 860, landscape: true, allPages: true })
}
