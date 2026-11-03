// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeDue, isOnHold, nextDueOn, punchesInWeek, scoreMonth, toDateKey, weekStart } from './schedule.js'

const created = '2026-09-01T12:00:00'
const daily = { id: 'd', frequency: 'daily', weekdays: [], month_day: null, created_at: created }
const weekly = { id: 'w', frequency: 'weekly', weekdays: [1], month_day: null, created_at: created } // Mondays
const monthly = { id: 'm', frequency: 'monthly', weekdays: [], month_day: 31, created_at: created }
const late = { ...daily, id: 'l', created_at: '2026-10-27T09:00:00' }
const gym = { id: 'g', frequency: 'punch', weekdays: [], month_day: null, punch_target: 4, created_at: created }
const D = (y, m, d) => new Date(y, m - 1, d)
const strikes = (r, id) => r.misses.filter((x) => x.task.id === id).reduce((s, x) => s + x.count, 0)

test('day tasks: strikes and completion rate', () => {
  const done = new Set(['d|2026-10-02', 'w|2026-10-05', 'd|2026-10-29'])
  const r = scoreMonth([daily, weekly, monthly, late], done, '2026-10-01', '2026-10-29')
  assert.equal(strikes(r, 'd'), 27)
  assert.equal(strikes(r, 'w'), 3)
  assert.equal(strikes(r, 'm'), 0) // the 31st hasn't happened yet
  assert.equal(strikes(r, 'l'), 2) // created Oct 27
  // due: daily 28 past + 1 checked today, weekly 4, late 2; done: 1 + today + 1 weekly
  assert.deepEqual([r.due, r.done], [35, 3])
})

test('first of the month starts clean; unchecked today is not a strike', () => {
  const r = scoreMonth([daily], new Set(), '2026-11-01', '2026-11-01')
  assert.deepEqual([r.due, r.done, r.misses.length], [0, 0, 0])
})

test('monthly on the 31st falls back to the last day of short months', () => {
  const r = scoreMonth([monthly], new Set(), '2027-02-01', '2027-03-01')
  assert.deepEqual(r.misses.map((x) => x.date), ['2027-02-28'])
})

test('punch cards: weeks run Monday to Sunday', () => {
  assert.equal(toDateKey(weekStart(D(2026, 10, 29))), '2026-10-26')
  assert.equal(toDateKey(weekStart(D(2026, 11, 1))), '2026-10-26')
})

test('punch cards: missed punches become strikes when the week ends', () => {
  const punches = new Set([
    'g|2026-09-29', 'g|2026-09-30', 'g|2026-10-02', 'g|2026-10-03', // 4: met
    'g|2026-10-06', 'g|2026-10-08', // 2: 2 strikes
    'g|2026-10-12', 'g|2026-10-13', 'g|2026-10-14', 'g|2026-10-15', 'g|2026-10-16', // 5: capped at 4
    'g|2026-10-27', // current week, not finished
  ])
  const r = scoreMonth([gym], punches, '2026-10-01', '2026-10-29')
  assert.deepEqual(r.misses.map((m) => [m.date, m.count]), [['2026-10-05', 2], ['2026-10-19', 4]])
  assert.deepEqual([r.due, r.done], [16, 10])
  assert.deepEqual(punchesInWeek(gym, punches, D(2026, 10, 29)), ['2026-10-27'])
  // a week ending on the 1st counts toward the new month
  const nov = scoreMonth([gym], punches, '2026-11-01', '2026-11-02')
  assert.deepEqual(nov.misses.map((m) => [m.date, m.count]), [['2026-10-26', 3]])
})

test('punch cards: the week a card is created in is skipped', () => {
  const r = scoreMonth([{ ...gym, created_at: '2026-10-07T10:00:00' }], new Set(), '2026-10-01', '2026-10-29')
  assert.deepEqual(r.misses.map((m) => m.date), ['2026-10-12', '2026-10-19'])
})

test('next due date shown on the checklist', () => {
  const monThu = { ...weekly, weekdays: [1, 4] }
  assert.equal(nextDueOn(daily, D(2026, 10, 29)), '2026-10-29')
  assert.equal(nextDueOn(monThu, D(2026, 10, 27)), '2026-10-29')
  assert.equal(nextDueOn(monThu, D(2026, 10, 30)), '2026-11-02')
  assert.equal(nextDueOn({ ...monthly, month_day: 15 }, D(2026, 10, 16)), '2026-11-15')
  assert.equal(nextDueOn(monthly, D(2026, 11, 3)), '2026-11-30')
  assert.equal(nextDueOn(late, D(2026, 10, 20)), null)
  assert.deepEqual(
    ['2026-10-29', '2026-10-30', '2026-11-02', '2026-11-15', '2026-10-28'].map((k) => describeDue(k, '2026-10-29')),
    ['today', 'tomorrow', 'Monday', 'Sun, Nov 15', 'yesterday'],
  )
})

test('on hold: paused days are never due', () => {
  const held = { ...daily, id: 'h1', paused_from: '2026-10-20', hold_periods: [] }
  const r = scoreMonth([held], new Set(), '2026-10-01', '2026-10-29')
  assert.equal(r.misses.length, 19) // Oct 1-19 only
  assert.equal(r.due, 19)
  assert.equal(nextDueOn(held, D(2026, 10, 29)), null) // hidden while on hold
})

test('on hold: resuming keeps the paused days out of strikes', () => {
  const resumed = { ...daily, id: 'h2', paused_from: null, hold_periods: [{ from: '2026-10-10', to: '2026-10-15' }] }
  const r = scoreMonth([resumed], new Set(), '2026-10-01', '2026-10-29')
  assert.equal(r.misses.length, 22) // 28 past days minus 6 held
  assert.equal(nextDueOn(resumed, D(2026, 10, 29)), '2026-10-29')
  assert.deepEqual(
    ['2026-10-09', '2026-10-10', '2026-10-15', '2026-10-16'].map((k) => isOnHold(resumed, k)),
    [false, true, true, false],
  )
})

test('on hold: tasks saved before holds existed still work', () => {
  assert.equal(scoreMonth([{ ...daily, id: 'h3' }], new Set(), '2026-10-01', '2026-10-29').misses.length, 28)
})

test('on hold: punch weeks touching a hold are skipped', () => {
  const held = { ...gym, id: 'g2', punch_target: 3, hold_periods: [{ from: '2026-10-14', to: '2026-10-20' }] }
  const r = scoreMonth([held], new Set(), '2026-10-01', '2026-10-29')
  assert.deepEqual(r.misses.map((m) => m.date), ['2026-09-28', '2026-10-05'])
})
