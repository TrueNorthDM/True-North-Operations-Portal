/**
 * "Your invoice was sent back" (owner, 1 December 2026): the approver sent a
 * contractor's invoice back with a reason. Until then this was in the bell
 * only, and someone who does not open the portal never knew (Barack,
 * November 2026). The reason, word for word, and one button to the invoice.
 *
 * Same look as North Time's other email (clock-stopped.ts): the gold rule, the
 * logo, a white card and one navy button, tables and inline styles, readable
 * with images blocked, light only. Pure.
 */

export interface InvoiceReturnedVars {
  /** "INV-2026-004". */
  number: string
  /** "November 2026". */
  month: string
  /** Who sent it back: "Arnaldo Oliveira". */
  by: string
  /** Their reason, as written. */
  reason: string
  /** Where the button goes: the invoice in the portal. */
  url: string
  /** The portal's origin, for the logo and the footer link. */
  origin: string
}

const e = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function renderInvoiceReturned(v: InvoiceReturnedVars): { subject: string; html: string; text: string } {
  const subject = `Your ${v.month} invoice was sent back (${v.number})`
  const pre = 'Fix it and send it again in the portal.'
  const title = 'Your invoice was sent back'
  const body = `${v.by} sent your ${v.month} invoice ${v.number} back to you, with this reason:`
  const quote = v.reason
  const after = 'Fix it and send it again in the portal, with the same number. Your approved hours stay approved.'
  const button = 'Open the invoice'
  const fine = 'In the portal, Home shows it too: "Send your invoice", with the reason.'
  const footer = 'Sent to you because an approver sent your invoice back.'
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${e(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600&family=Raleway:wght@800;900&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:#f1efe8;">
<!-- Preheader: the line inboxes show next to the subject. -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1efe8;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e4e7ec;border-radius:14px;overflow:hidden;">
      <!-- Gold rule and top bar, as in the portal -->
      <tr><td style="height:3px;background:#F2C40A;font-size:0;line-height:0;">&nbsp;</td></tr>
      <tr><td style="padding:20px 32px 16px;border-bottom:1px solid #e4e7ec;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:bottom;"><img src="${e(v.origin)}/logos/true-north.png" width="92" alt="True North Digital Marketing" style="display:block;width:92px;height:auto;border:0;font-family:Raleway,Arial,sans-serif;font-weight:900;font-size:16px;color:#012358;"></td>
          <td style="vertical-align:bottom;padding:0 0 3px 10px;font-family:'Open Sans',Arial,sans-serif;font-size:13px;font-weight:600;color:#8593a4;">Operations Portal</td>
        </tr></table>
      </td></tr>
      <!-- Body -->
      <tr><td style="padding:30px 32px 8px;font-family:'Open Sans',Arial,sans-serif;color:#435066;">
        <h1 style="margin:0 0 12px;font-family:Raleway,Arial,sans-serif;font-weight:900;font-size:26px;line-height:1.25;color:#012358;">${e(title)}</h1>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#435066;">${e(body)}</p>
        <p style="margin:0 0 16px;padding:12px 14px;background:#fdf8e7;border:1px solid #f0e2a8;border-radius:10px;font-size:15px;line-height:1.6;color:#012358;">${e(quote)}</p>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#435066;">${e(after)}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="border-radius:10px;background:#012358;">
            <a href="${e(v.url)}" style="display:inline-block;padding:14px 28px;font-family:Raleway,Arial,sans-serif;font-weight:800;font-size:15px;color:#ffffff;text-decoration:none;border-radius:10px;">${e(button)}</a>
          </td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:22px 32px 26px;font-family:'Open Sans',Arial,sans-serif;">
        <p style="margin:0;font-size:12.5px;line-height:1.6;color:#8593a4;">${e(fine)}</p>
      </td></tr>
      <!-- Footer -->
      <tr><td style="padding:16px 32px 22px;border-top:1px solid #e4e7ec;font-family:'Open Sans',Arial,sans-serif;font-size:12px;line-height:1.6;color:#8593a4;">
        ${e(footer)}<br>
        <a href="${e(v.origin)}" style="color:#1E7D7F;text-decoration:none;font-weight:600;">True North Operations Portal</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>
`
  const text = [title, '', body, '', `"${quote}"`, '', after, '', `${button}: ${v.url}`, '', fine, '', footer].join('\n')
  return { subject, html, text }
}
