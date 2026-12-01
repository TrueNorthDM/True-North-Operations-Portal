/**
 * When the server drew the layout, for the rail to know a refresh happened (Sidebar renderedAt,
 * owner, 1 December 2026). Read once per server render, outside the component body.
 */
export async function renderStamp(): Promise<number> {
  return Date.now()
}
