// Lemody's admin panel opens a take from today's top inside the real app
// (/?adminTake=<id>&adminKey=<key>): the full result, graph and playback, and the singer's
// voice even when they kept it private. The key is made on the server for that one take and
// runs out after a few hours. In this view there are no ads and no visit counting.

const TAKE = /^[\w-]{4,64}$/
const KEY = /^\d{6,12}\.[a-f0-9]{32}$/

export interface AdminView {
  take: string
  key: string
}

export function parseAdminView(search: string): AdminView | null {
  const q = new URLSearchParams(search)
  const take = q.get('adminTake') ?? ''
  const key = q.get('adminKey') ?? ''
  return TAKE.test(take) && KEY.test(key) ? { take, key } : null
}

let view: AdminView | null = typeof location === 'undefined' ? null : parseAdminView(location.search)

/** The admin view this page was opened as (null: a normal visit). */
export const adminView = (): AdminView | null => view

/** "?admin=<key>" for a request about this take (in the admin view), else "". */
export function adminQuery(takeId: string): string {
  return view && view.take === takeId ? `?admin=${encodeURIComponent(view.key)}` : ''
}

/** Tests only. */
export function setAdminView(v: AdminView | null) {
  view = v
}
