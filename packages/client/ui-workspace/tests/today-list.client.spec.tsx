// @vitest-environment jsdom
/** The start page lists what waits for the user first, and a row only opens its Session. */
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { TodayList, type TodayListProps } from '../src/client/TodayList.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const sid = (id: string) => brandString<SessionId>(id)
const idle = { running: false, pendingInteraction: undefined, completionUnread: false, completionFailed: false }

function bench(ids: readonly string[], statuses: Readonly<Record<string, object>> = {}) {
  const open = vi.fn()
  const updatedAt = Date.now()
  const sessions = {
    ids: ids.map(sid), phase: 'ready', projectionsBySession: {},
    byId: Object.fromEntries(ids.map(id => [id, {
      id: sid(id), title: id, displayTitle: id, running: false, blank: false, updatedAt, retainedBy: {},
    }])),
  }
  const workspaces = { items: [{ id: 'w', title: 'shop', sessionIds: [sid('approve')] }], archivedSessionIds: [] }
  const seat = (value: unknown) => (pick: (snapshot: unknown) => unknown) => pick(value)
  const props = {
    useSessions: seat(sessions), useWorkspaces: seat(workspaces), open, t: makeTranslate(en, commonEn),
    useSessionStatus: seat(new Map(Object.entries(statuses).map(([id, over]) => [sid(id), { ...idle, ...over }]))),
  }
  return { open, view: render(<TodayList {...props as never as TodayListProps} />) }
}

it('renders nothing on a day without work', () => {
  expect(bench([]).view.container.childElementCount).toBe(0)
})

it('names the decision first and opens the Session without answering it', () => {
  const { open, view } = bench(['done', 'work', 'approve'], {
    work: { running: true }, approve: { running: true, pendingInteraction: { kind: 'approval' } },
  })
  const rows = view.getAllByRole('button')
  expect(rows.map(row => row.getAttribute('data-today-state'))).toEqual(['warning', 'ongoing', 'idle'])
  expect(rows[0]?.textContent).toContain('Needs you: approve or reject a step')
  expect(rows[0]?.textContent).toContain('shop')
  expect(rows[1]?.textContent).toContain('Working')
  fireEvent.click(rows[0]!)
  expect(open.mock.calls).toEqual([['approve']])
})
