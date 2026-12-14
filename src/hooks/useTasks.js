import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  fetchTasks, insertTask, insertTasks, updateTaskRow,
  deleteSeriesFrom, purgeOldDeleted, toISODate, computeRemindAt,
} from '../lib/tasks'
import { occurrences } from '../lib/recurrence'

const TASKS_KEY = 'sentinel.tasks.v1'

const defaultTasks = [
  { id: 1, title: 'Client call with RSM', time: '09:00 AM', duration: 60, hasReminder: true, isUrgent: false, completed: false, subtasks: [] },
  { id: 2, title: 'Edit video for Champions for Growth', time: '02:00 PM', duration: 120, hasReminder: false, isUrgent: false, completed: false, subtasks: [
    { id: 's1', title: 'Pull selects', done: true },
    { id: 's2', title: 'Rough cut', done: false },
    { id: 's3', title: 'Color + export', done: false },
  ] },
]

function readLocal() {
  try {
    const saved = localStorage.getItem(TASKS_KEY)
    if (saved) return JSON.parse(saved)
  } catch (e) { /* ignore corrupt storage */ }
  return null
}

export default function useTasks() {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  // Surfaced in the UI — a failed save must never just vanish silently.
  const [error, setError] = useState(null)
  const tasksRef = useRef(tasks)
  const userIdRef = useRef(null)
  const initStarted = useRef(false) // guards against StrictMode double-run

  useEffect(() => { tasksRef.current = tasks }, [tasks])

  // Split a fresh set of rows into live vs recently-deleted (30-day grace;
  // anything older has already been purged). Shared by the initial load and by
  // every later refresh, so both land in exactly the same shape.
  const applyRows = useCallback((rows) => {
    const cutoff = Date.now() - 30 * 86_400_000
    setTasks(rows.filter(r => !r.deletedAt))
    setDeletedTasks(rows
      .filter(r => r.deletedAt && new Date(r.deletedAt).getTime() > cutoff)
      .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt)))
  }, [])

  // ---- Local mode (no Supabase): tasks live in localStorage ----
  useEffect(() => {
    if (isSupabaseConfigured) return
    setTasks(readLocal() ?? defaultTasks)
    setLoading(false)
  }, [])

  useEffect(() => {
    if (isSupabaseConfigured || loading) return
    try { localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)) } catch (e) { /* non-fatal */ }
  }, [tasks, loading])

  // ---- DB mode: load from Supabase, migrating any localStorage tasks once ----
  useEffect(() => {
    if (!isSupabaseConfigured) return
    if (initStarted.current) return // run exactly once (survives StrictMode remount)
    initStarted.current = true
    ;(async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { setLoading(false); return }
        userIdRef.current = user.id

        let rows = await fetchTasks()

        if (rows.length === 0) {
          const local = readLocal()
          if (local && local.length > 0) {
            const migrated = []
            for (const t of local) {
              try { migrated.push(await insertTask(t, user.id)) }
              catch (e) { console.error('Task migration failed for one item:', e) }
            }
            rows = migrated
            localStorage.removeItem(TASKS_KEY) // migrated — don't re-import
          }
        }
        applyRows(rows)
        purgeOldDeleted().catch(() => { /* best-effort cleanup */ })
      } catch (e) {
        console.error('Failed to load tasks:', e)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  /* Pull the current state of the world from the server.
     Without this the app showed whatever it loaded at startup forever — edit a
     task on your phone and the desktop kept showing the old version until a full
     page reload. */
  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return
    try {
      applyRows(await fetchTasks())
    } catch (e) {
      console.error('Task refresh failed:', e)
    }
  }, [])

  // Coming back to a tab that's been sitting there is exactly when its data is
  // most likely stale — you were just doing something on the other device.
  // Throttled so flicking between windows doesn't hammer the database.
  const lastSync = useRef(0)
  useEffect(() => {
    if (!isSupabaseConfigured) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastSync.current < 8000) return
      lastSync.current = Date.now()
      refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [refresh])

  // ---- Handlers (optimistic local update + DB write when configured) ----
  const addTask = useCallback(async (data) => {
    const base = {
      isUrgent: false,
      completed: false,
      subtasks: [],
      date: toISODate(new Date()),
      ...data,
    }

    // A repeating task becomes one real row per occurrence, sharing a series id.
    // Each occurrence then has its own checkbox, subtasks and edits.
    const repeats = Boolean(base.recurrence) && Boolean(base.date)

    if (isSupabaseConfigured) {
      try {
        setError(null)
        if (repeats) {
          const seriesId = crypto.randomUUID()
          const rows = occurrences(base.date, base.recurrence).map(date => ({
            ...base, date, seriesId,
          }))
          const created = await insertTasks(rows, userIdRef.current)
          setTasks(prev => [...prev, ...created])
          return created[0]
        } else {
          const created = await insertTask({ ...base, recurrence: null }, userIdRef.current)
          setTasks(prev => [...prev, created])
          return created   // so callers can jump to / flash the new task
        }
      } catch (e) {
        console.error('Add task failed:', e)
        setError(e.message || 'Could not save that task')
        // Re-throw so awaiting callers (e.g. the assistant's duplicate confirm)
        // can show the failure instead of silently reporting success. Fire-and-
        // forget callers are unaffected (a rejected promise they don't await just
        // logs — the same DB error we already console.error above).
        throw e
      }
    } else {
      const rows = repeats
        ? occurrences(base.date, base.recurrence).map((date, i) => ({
            ...base, date, id: Date.now() + i, seriesId: 'local',
          }))
        : [{ id: Date.now(), ...base }]
      setTasks(prev => [...prev, ...rows])
      return rows[0]
    }
  }, [])

  // Make a fresh copy of a task: same title/time/duration/reminder and a clean
  // (unchecked) copy of its subtasks. Deliberately starts uncompleted and drops
  // any recurrence/series link — a duplicate is a new one-off, not a member of
  // the original's series. Pass `date` (YYYY-MM-DD) to drop the copy on another
  // day (e.g. reuse a block on the next shoot day); omit to keep the same day.
  // Pass `time` to land the copy at a different start time (the assistant's
  // "again tomorrow at 4" path); omit to keep the original's.
  const duplicateTask = useCallback((task, date, time) => {
    const newSubId = () => (crypto?.randomUUID ? crypto.randomUUID() : `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`)
    const { id, seriesId, recurrence, completed, subtasks, ...rest } = task
    return addTask({
      ...rest,
      ...(date !== undefined ? { date } : {}),
      ...(time !== undefined ? { time } : {}),
      completed: false,
      subtasks: (subtasks || [])
        .filter(s => !s.deletedAt)   // a copy never inherits a deleted subtask
        .map(s => ({ id: newSubId(), title: s.title, done: false })),
    })
  }, [addTask])

  // Soft-deleted tasks — hidden everywhere, restorable from "Recently deleted"
  // for 30 days. Deletes also silence the reminder so a hidden task never buzzes.
  const [deletedTasks, setDeletedTasks] = useState([])

  // Stop a repeating task: remove this occurrence and everything after it.
  const deleteSeries = useCallback((seriesId, fromDate) => {
    const deletedAt = new Date().toISOString()
    const going = tasksRef.current.filter(t => t.seriesId === seriesId && t.date >= fromDate)
    setTasks(prev => prev.filter(t => !(t.seriesId === seriesId && t.date >= fromDate)))
    setDeletedTasks(prev => [
      ...going.map(t => ({ ...t, deletedAt, hasReminder: false })),
      ...prev,
    ])
    if (isSupabaseConfigured) {
      deleteSeriesFrom(seriesId, fromDate).catch(e => console.error('Delete series failed:', e))
    }
  }, [])

  const updateTask = useCallback((id, data) => {
    const cur = tasksRef.current.find(t => t.id === id)

    // Callers only ever SEE live subtasks (soft-deleted ones are filtered out of
    // the exported tasks), so any write that replaces the array would silently
    // drop them. Re-attach the hidden ones the incoming array doesn't mention.
    if (Array.isArray(data.subtasks) && cur) {
      const incoming = new Set(data.subtasks.map(s => s.id))
      const hidden = (cur.subtasks || []).filter(s => s.deletedAt && !incoming.has(s.id))
      if (hidden.length) data = { ...data, subtasks: [...data.subtasks, ...hidden] }
    }

    // "Stop repeating" from the edit form: this occurrence becomes a one-off,
    // and the series' LATER occurrences are removed (soft — they land in
    // Recently deleted). Earlier occurrences stay as history.
    if (data.stopRepeat && cur?.seriesId) {
      const { stopRepeat: _sr, recurrence: _rc, ...rest } = data
      const seriesId = cur.seriesId
      const after = cur.date
      const deletedAt = new Date().toISOString()
      const going = tasksRef.current.filter(t => t.seriesId === seriesId && t.date > after && t.id !== id)
      setDeletedTasks(prev => [
        ...going.map(t => ({ ...t, deletedAt, hasReminder: false })),
        ...prev,
      ])
      const patch = { ...rest, seriesId: null, recurrence: null }
      patch.remindAt = computeRemindAt({ ...cur, ...rest })
      patch.reminderFiredAt = null
      setTasks(prev => prev
        .filter(t => !(t.seriesId === seriesId && t.date > after && t.id !== id))
        .map(t => (t.id === id
          ? { ...t, ...rest, seriesId: null, recurrence: null, remindAt: patch.remindAt }
          : t)))
      if (isSupabaseConfigured) {
        updateTaskRow(id, patch).catch(e => { console.error('Update failed:', e); setError(e.message || 'A change could not be saved') })
        const d = new Date(`${after}T00:00:00`); d.setDate(d.getDate() + 1)
        deleteSeriesFrom(seriesId, toISODate(d)).catch(e => console.error('Series stop failed:', e))
      }
      return
    }

    // A Repeat chosen while editing a one-off: this task becomes the series'
    // first occurrence, and the future occurrences are created after it (fresh
    // unchecked copies of its subtasks). Tasks already in a series never get
    // here — the form hides Repeat for them.
    if (data.recurrence && cur && !cur.seriesId && (data.date ?? cur.date)) {
      const seriesId = crypto?.randomUUID ? crypto.randomUUID() : `s${Date.now()}`
      const merged = { ...cur, ...data, seriesId }
      const patch = { ...data, seriesId }
      patch.remindAt = computeRemindAt(merged)
      patch.reminderFiredAt = null
      setTasks(prev => prev.map(t => (t.id === id ? { ...merged, remindAt: patch.remindAt } : t)))

      const newSubId = () => (crypto?.randomUUID ? crypto.randomUUID() : `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`)
      const { id: _id, remindAt: _ra, position: _pos, ...blueprint } = merged
      const copies = occurrences(merged.date, data.recurrence)
        .filter(d => d !== merged.date)
        .map(date => ({
          ...blueprint,
          date,
          completed: false,
          subtasks: (merged.subtasks || [])
            .filter(s => !s.deletedAt)
            .map(s => ({ id: newSubId(), title: s.title, done: false })),
        }))

      if (isSupabaseConfigured) {
        updateTaskRow(id, patch).catch(e => { console.error('Update failed:', e); setError(e.message || 'A change could not be saved') })
        if (copies.length) {
          insertTasks(copies, userIdRef.current)
            .then(created => setTasks(prev => [...prev, ...created]))
            .catch(e => {
              console.error('Series creation failed:', e)
              setError('Saved the task, but creating its repeats failed')
            })
        }
      } else {
        setTasks(prev => [...prev, ...copies.map((c, i) => ({ ...c, id: Date.now() + i }))])
      }
      return
    }

    const patch = { ...data }
    // If a reminder-relevant field changed, recompute when it fires and re-arm it.
    if ('date' in data || 'time' in data || 'hasReminder' in data
      || 'reminderLeadMin' in data || 'reminderRepeatMin' in data) {
      patch.remindAt = computeRemindAt({ ...cur, ...data })
      patch.reminderFiredAt = null
    }
    // Mirror the recomputed remindAt into local state too, so the snoozed-vs-
    // scheduled check stays accurate without waiting for a reload.
    const local = 'remindAt' in patch ? { ...data, remindAt: patch.remindAt } : data
    setTasks(prev => prev.map(t => (t.id === id ? { ...t, ...local } : t)))
    if (isSupabaseConfigured) updateTaskRow(id, patch).catch(e => { console.error('Update failed:', e); setError(e.message || 'A change could not be saved') })
  }, [])

  // A subtask isn't a row, so it can't be soft-deleted the way a task is. Instead
  // it's stamped deletedAt IN PLACE inside its parent's array: hidden everywhere,
  // but still there to restore from "Recently deleted". (A toast alone is a
  // six-second net, not a spot — the same call Chris made for task deletes.)
  const deleteSubtask = useCallback((taskId, subId) => {
    const t = tasksRef.current.find(x => x.id === taskId)
    if (!t) return
    const deletedAt = new Date().toISOString()
    updateTask(taskId, {
      subtasks: (t.subtasks || []).map(s => (s.id === subId ? { ...s, deletedAt } : s)),
    })
  }, [updateTask])

  const restoreSubtask = useCallback((taskId, subId) => {
    const t = tasksRef.current.find(x => x.id === taskId)
    if (!t) return
    updateTask(taskId, {
      subtasks: (t.subtasks || []).map(s => {
        if (s.id !== subId) return s
        const { deletedAt: _gone, ...live } = s
        return live
      }),
    })
  }, [updateTask])

  // Deleting is instant but SOFT: the row is stamped deleted_at (reminder
  // silenced) and lands in "Recently deleted", restorable for 30 days. The
  // 6-second toast is just the quick catch; the section is the real net.
  const [undoableDelete, setUndoableDelete] = useState(null)   // { task } | null
  const undoDeleteTimer = useRef(null)
  useEffect(() => () => { if (undoDeleteTimer.current) clearTimeout(undoDeleteTimer.current) }, [])

  const deleteTask = useCallback((id) => {
    const t = tasksRef.current.find(x => x.id === id)
    if (!t) return
    const deletedAt = new Date().toISOString()
    setTasks(prev => prev.filter(x => x.id !== id))
    setDeletedTasks(prev => [{ ...t, deletedAt, hasReminder: false }, ...prev])
    if (isSupabaseConfigured) {
      updateTaskRow(id, { deletedAt, hasReminder: false, reminderFiredAt: null })
        .catch(e => console.error('Delete failed:', e))
    }
    if (undoDeleteTimer.current) clearTimeout(undoDeleteTimer.current)
    setUndoableDelete({ task: t })
    undoDeleteTimer.current = setTimeout(() => setUndoableDelete(null), 6000)
  }, [])

  // Bring a deleted task back — same row, same id; just clears the stamp.
  // (The reminder stays off after a restore; re-arm it with the bell.)
  const restoreTask = useCallback((id) => {
    const t = deletedTasks.find(x => x.id === id)
    if (!t) return
    setDeletedTasks(prev => prev.filter(x => x.id !== id))
    const { deletedAt: _d, ...live } = t
    setTasks(prev => [...prev, live])
    if (isSupabaseConfigured) {
      updateTaskRow(id, { deletedAt: null }).catch(e => console.error('Restore failed:', e))
    }
  }, [deletedTasks])

  const undoDelete = useCallback(() => {
    const entry = undoableDelete
    if (!entry) return
    setUndoableDelete(null)
    if (undoDeleteTimer.current) clearTimeout(undoDeleteTimer.current)
    restoreTask(entry.task.id)
  }, [undoableDelete, restoreTask])

  const dismissUndoDelete = useCallback(() => {
    if (undoDeleteTimer.current) clearTimeout(undoDeleteTimer.current)
    setUndoableDelete(null)
  }, [])

  // Persist a drag-reorder of the task list: give the reordered ids sequential
  // positions (the list sorts by position), and write each row.
  const reorderTasks = useCallback((orderedIds) => {
    const posById = new Map(orderedIds.map((id, i) => [id, i]))
    setTasks(prev => prev.map(t => (posById.has(t.id) ? { ...t, position: posById.get(t.id) } : t)))
    if (isSupabaseConfigured) {
      orderedIds.forEach((id, i) => {
        updateTaskRow(id, { position: i }).catch(e => console.error('Reorder failed:', e))
      })
    }
  }, [])

  const toggleReminder = useCallback((id) => {
    const t = tasksRef.current.find(x => x.id === id)
    if (!t) return
    const next = !t.hasReminder
    const remindAt = computeRemindAt({ ...t, hasReminder: next })
    setTasks(prev => prev.map(x => (x.id === id ? { ...x, hasReminder: next, remindAt } : x)))
    if (isSupabaseConfigured) {
      updateTaskRow(id, { hasReminder: next, remindAt, reminderFiredAt: null }).catch(e => console.error(e))
    }
  }, [])

  // Push a reminder later without touching the task's scheduled time. Sets an
  // absolute new fire time and re-arms it (clears the fired stamp) so the
  // scheduler buzzes again when it comes due. Used by the notification-tap flow.
  const snoozeTask = useCallback((id, untilISO) => {
    const t = tasksRef.current.find(x => x.id === id)
    if (!t) return
    setTasks(prev => prev.map(x => (
      x.id === id ? { ...x, hasReminder: true, remindAt: untilISO, reminderFiredAt: null } : x
    )))
    if (isSupabaseConfigured) {
      updateTaskRow(id, { hasReminder: true, remindAt: untilISO, reminderFiredAt: null })
        .catch(e => console.error('Snooze failed:', e))
    }
  }, [])

  // Take back a snooze: restore the reminder to its natural scheduled fire time
  // (from the task's own date/time/lead) and re-arm it.
  const unsnoozeTask = useCallback((id) => {
    const t = tasksRef.current.find(x => x.id === id)
    if (!t) return
    const remindAt = computeRemindAt(t)
    setTasks(prev => prev.map(x => (x.id === id ? { ...x, remindAt, reminderFiredAt: null } : x)))
    if (isSupabaseConfigured) {
      updateTaskRow(id, { remindAt, reminderFiredAt: null })
        .catch(e => console.error('Unsnooze failed:', e))
    }
  }, [])

  const toggleComplete = useCallback((id) => {
    const t = tasksRef.current.find(x => x.id === id)
    if (!t) return
    const next = !t.completed
    setTasks(prev => prev.map(x => (x.id === id ? { ...x, completed: next } : x)))
    if (isSupabaseConfigured) {
      // Verified, not fire-and-forget: a silently-failed check-off leaves the
      // app and the database disagreeing (and the brief trusting the database).
      updateTaskRow(id, { completed: next }).catch(e => {
        console.error('Complete failed:', e)
        setTasks(prev => prev.map(x => (x.id === id ? { ...x, completed: !next } : x)))
        setError(`Couldn't save that check-off: ${e.message}`)
      })
    }
  }, [])

  const toggleSubtask = useCallback((taskId, subId) => {
    const t = tasksRef.current.find(x => x.id === taskId)
    if (!t) return
    const nextSubs = (t.subtasks || []).map(s => (s.id === subId ? { ...s, done: !s.done } : s))
    setTasks(prev => prev.map(x => (x.id === taskId ? { ...x, subtasks: nextSubs } : x)))
    if (isSupabaseConfigured) updateTaskRow(taskId, { subtasks: nextSubs }).catch(e => console.error(e))
  }, [])

  // Outside this hook a task shows only its LIVE subtasks; the soft-deleted ones
  // are surfaced separately for "Recently deleted" (and aged out at 30 days there,
  // matching how deleted tasks behave).
  const visibleTasks = useMemo(
    () => tasks.map(t => (
      (t.subtasks || []).some(s => s.deletedAt)
        ? { ...t, subtasks: t.subtasks.filter(s => !s.deletedAt) }
        : t
    )),
    [tasks],
  )

  const deletedSubtasks = useMemo(() => {
    const cutoff = Date.now() - 30 * 86_400_000
    const out = []
    for (const t of tasks) {
      for (const s of t.subtasks || []) {
        // Parked carryover isn't deleted — it's waiting in its own section.
        if (s.leftover) continue
        if (s.deletedAt && new Date(s.deletedAt).getTime() > cutoff) {
          out.push({ key: `${t.id}:${s.id}`, taskId: t.id, taskTitle: t.title, sub: s })
        }
      }
    }
    return out.sort((a, b) => new Date(b.sub.deletedAt) - new Date(a.sub.deletedAt))
  }, [tasks])

  /* ---- Carryover ----
     An unfinished subtask on a day that has passed gets PARKED: stamped
     deletedAt, so it leaves that day (a finished day should list what actually
     got done), plus a `leftover` marker that routes it to the Carryover section
     rather than "Recently deleted". Resolving one drops the marker, at which
     point it's an ordinary deleted subtask and restorable like any other.

     Both mutators take every id for a parent at once. A write per subtask would
     clobber, since each rebuilds the array from state that hasn't caught up. */
  const parkLeftovers = useCallback((byTaskId) => {
    const deletedAt = new Date().toISOString()
    for (const [taskId, ids] of byTaskId) {
      const t = tasksRef.current.find(x => x.id === taskId)
      if (!t) continue
      updateTask(taskId, {
        subtasks: (t.subtasks || []).map(s => (
          ids.has(s.id) ? { ...s, deletedAt, leftover: true } : s
        )),
      })
    }
  }, [updateTask])

  const resolveLeftover = useCallback((taskId, subId) => {
    const t = tasksRef.current.find(x => x.id === taskId)
    if (!t) return
    const deletedAt = new Date().toISOString()
    updateTask(taskId, {
      subtasks: (t.subtasks || []).map(s => (
        s.id === subId ? { ...s, leftover: false, deletedAt } : s
      )),
    })
  }, [updateTask])


  /* "I did it — I just forgot to tick it."
     Puts a parked step back on the day it was planned, marked done. That date
     is the only honest destination: carrying it to today would claim the work
     happened today, and a free date picker would let you invent history while
     turning a one-tap correction into a decision.

     One write, not restore-then-toggle. Two writes race on the ref the second
     one reads, and a half-landed pair leaves the step live but unticked — which
     reads as a miss on a day that was actually a win, the exact wrong answer. */
  const completeLeftoverInPlace = useCallback((taskId, subId) => {
    const t = tasksRef.current.find(x => x.id === taskId)
    if (!t) return
    updateTask(taskId, {
      subtasks: (t.subtasks || []).map(s => {
        if (s.id !== subId) return s
        const { deletedAt: _gone, ...live } = s
        return { ...live, leftover: false, done: true }
      }),
    })
  }, [updateTask])

  const leftoverSubtasks = useMemo(() => {
    const out = []
    for (const t of tasks) {
      for (const s of t.subtasks || []) {
        if (s.leftover && !s.done) {
          out.push({ parentId: t.id, parentTitle: t.title, date: t.date, sub: s })
        }
      }
    }
    return out
  }, [tasks])

  return {
    tasks: visibleTasks, loading, error, clearError: () => setError(null),
    refresh,
    addTask, updateTask, deleteTask, deleteSeries, duplicateTask, reorderTasks,
    deletedTasks, restoreTask, undoableDelete, undoDelete, dismissUndoDelete,
    deleteSubtask, restoreSubtask, deletedSubtasks,
    parkLeftovers, resolveLeftover, completeLeftoverInPlace, leftoverSubtasks,
    toggleReminder, snoozeTask, unsnoozeTask, toggleComplete, toggleSubtask,
  }
}
