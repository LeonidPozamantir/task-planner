import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'

type TaskFilter = 'All tasks' | 'To do' | 'Completed'
type AppTab = 'Current plan' | 'About'

interface Task {
  id: number
  title: string
  duration: number
  done: boolean
  plannedStart?: number
  plannedEnd?: number
}

interface ScheduledTask {
  start: number
  end: number
}

const starterTasks: Task[] = [
  { id: 1, title: 'Plan the week ahead', duration: 45, done: false },
  { id: 2, title: 'Reply to important emails', duration: 30, done: false },
  { id: 3, title: 'Take a proper lunch break', duration: 60, done: true },
]

function currentMinute() {
  const now = new Date()
  return now.getHours() * 60 + now.getMinutes()
}

function formatTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`
}

const filters: TaskFilter[] = ['All tasks', 'To do', 'Completed']

function App() {
  const [tasks, setTasks] = useState(starterTasks)
  const [filter, setFilter] = useState<TaskFilter>('All tasks')
  const [activeTab, setActiveTab] = useState<AppTab>('Current plan')
  const [title, setTitle] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null)
  const [openMenuTaskId, setOpenMenuTaskId] = useState<number | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null)
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDuration, setEditDuration] = useState('')
  const [duration, setDuration] = useState('30')
  const [scheduleStart, setScheduleStart] = useState(currentMinute)
  const [draggedTaskId, setDraggedTaskId] = useState<number | null>(null)
  const dragStartOrder = useRef<Task[] | null>(null)
  const validDrop = useRef(false)

  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (filter === 'To do') return !task.done
    if (filter === 'Completed') return task.done
    return true
  }), [tasks, filter])

  const remaining = tasks.filter((task) => !task.done).length
  let nextStart = scheduleStart
  const scheduledTasks = new Map<number, ScheduledTask>()
  tasks.forEach((task) => {
    const start = task.done && task.plannedStart != null ? task.plannedStart : nextStart
    const end = task.done && task.plannedEnd != null ? task.plannedEnd : start + task.duration
    scheduledTasks.set(task.id, { start, end })
    if (!task.done) nextStart = end
  })

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    setTasks((current) => [...current, { id: Date.now(), title: cleanTitle, duration: Number(duration), done: false }])
    setScheduleStart(currentMinute())
    setTitle('')
  }

  function toggleTask(id: number) {
    const plannedTime = scheduledTasks.get(id)
    setTasks((current) => current.map((item) => {
      if (item.id !== id) return item
      const completing = !item.done
      return {
        ...item,
        done: completing,
        ...(completing && plannedTime ? { plannedStart: plannedTime.start, plannedEnd: plannedTime.end } : {}),
      }
    }))
    setScheduleStart(currentMinute())
  }

  function moveTask(draggedId: number | null, targetId: number, insertAfter = false) {
    if (draggedId == null || draggedId === targetId) return
    setTasks((current) => {
      const from = current.findIndex((task) => task.id === draggedId)
      if (from < 0 || !current.some((task) => task.id === targetId)) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      const targetIndex = next.findIndex((task) => task.id === targetId)
      if (targetIndex < 0) return current
      next.splice(targetIndex + (insertAfter ? 1 : 0), 0, moved)
      return next
    })
  }

  function moveSelectedTask(direction: -1 | 1) {
    if (selectedTaskId == null) return
    setTasks((current) => {
      const from = current.findIndex((task) => task.id === selectedTaskId)
      const to = from + direction
      if (from < 0 || to < 0 || to >= current.length) return current
      const next = [...current]
      ;[next[from], next[to]] = [next[to], next[from]]
      return next
    })
  }

  function startEditing(task: Task) {
    setEditTitle(task.title)
    setEditDuration(String(task.duration))
    setEditingTaskId(task.id)
    setOpenMenuTaskId(null)
  }

  function saveTaskEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = editTitle.trim()
    const cleanDuration = Number(editDuration)
    if (!cleanTitle || !Number.isFinite(cleanDuration) || cleanDuration < 1 || cleanDuration > 1440) return
    setTasks((current) => current.map((task) => task.id === editingTaskId
      ? { ...task, title: cleanTitle, duration: cleanDuration, plannedStart: undefined, plannedEnd: undefined }
      : task))
    setEditingTaskId(null)
  }

  function deleteTask(task: Task) {
    setOpenMenuTaskId(null)
    setDeletingTaskId(task.id)
  }

  function confirmDeleteTask() {
    if (deletingTaskId === null) return
    setTasks((current) => current.filter((item) => item.id !== deletingTaskId))
    if (selectedTaskId === deletingTaskId) setSelectedTaskId(null)
    setDeletingTaskId(null)
  }

  const selectedIndex = tasks.findIndex((task) => task.id === selectedTaskId)

  const timelineStart = Math.floor(scheduleStart / 60) * 60
  const timelineEnd = Math.ceil((Math.max(nextStart, scheduleStart + 60) + 60) / 60) * 60
  const pixelsPerMinute = 1.25

  return (
    <main className="page-shell">
      <section className="main-content" id="top">
        <div className="content-wrap">

          <div className="planner-layout">
          <nav className="side-panel" aria-label="Main sections">
            <div className="side-panel-title">Task planner</div>
            <div className="side-panel-tabs" role="tablist" aria-label="Planner sections">
              {(['Current plan', 'About'] as AppTab[]).map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'selected' : ''} onClick={() => setActiveTab(tab)}>{tab}</button>)}
            </div>
          </nav>
          {activeTab === 'Current plan' ? <div className="plan-workspace">
          <section className="task-panel" aria-label="Your tasks">
            <div className="panel-heading">
              <div><h2>Your tasks</h2><p>{remaining === 1 ? '1 thing' : `${remaining} things`} left to do</p></div>
              <div className="progress-ring" aria-label={`${tasks.length - remaining} of ${tasks.length} completed`}><span>{tasks.length ? Math.round((tasks.length - remaining) / tasks.length * 100) : 0}<small>%</small></span></div>
            </div>

            <form className="add-form" onSubmit={addTask}>
              <label className="sr-only" htmlFor="task-title">Task name</label>
              <span className="plus">+</span>
              <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task…" required />
              <label className="sr-only" htmlFor="task-duration">Estimated duration in minutes</label>
              <input id="task-duration" className="duration-input" type="number" min="1" max="1440" value={duration} onChange={(event) => setDuration(event.target.value)} aria-label="Estimated duration in minutes" required />
              <span className="duration-unit">min</span>
              <button type="submit" className="add-button">Add task <span>↗</span></button>
            </form>

            <div className="list-toolbar">
              <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
                {filters.map((item) => <button key={item} type="button" role="tab" aria-selected={filter === item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}
              </div>
              <div className="toolbar-actions"><span className="task-count">{visibleTasks.length} {visibleTasks.length === 1 ? 'TASK' : 'TASKS'}</span><div className="selection-actions" aria-label="Manage selected task"><button type="button" aria-label="Move selected task up" title="Move up" disabled={selectedIndex <= 0} onClick={() => moveSelectedTask(-1)}>↑</button><button type="button" aria-label="Move selected task down" title="Move down" disabled={selectedIndex < 0 || selectedIndex >= tasks.length - 1} onClick={() => moveSelectedTask(1)}>↓</button><button type="button" aria-label="Edit selected task" title="Edit" disabled={selectedIndex < 0} onClick={() => { const task = tasks[selectedIndex]; if (task) startEditing(task) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" /></svg></button><button className="delete-icon-button" type="button" aria-label="Delete selected task" title="Delete" disabled={selectedIndex < 0} onClick={() => { const task = tasks[selectedIndex]; if (task) deleteTask(task) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button></div><button className="refresh-button" type="button" onClick={() => setScheduleStart(currentMinute())}>↻ Refresh</button></div>
            </div>

            <ul className="task-list">
              {visibleTasks.map((task) => (
                <li
                  className={`task-row ${task.done ? 'is-done' : ''} ${selectedTaskId === task.id ? 'is-selected' : ''} ${draggedTaskId === task.id ? 'is-dragging' : ''}`}
                  key={task.id}
                  draggable
                  onDragStart={(event: DragEvent<HTMLLIElement>) => {
                    dragStartOrder.current = tasks
                    validDrop.current = false
                    setDraggedTaskId(task.id)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', String(task.id))
                  }}
                  onDragOver={(event: DragEvent<HTMLLIElement>) => {
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    const bounds = event.currentTarget.getBoundingClientRect()
                    moveTask(draggedTaskId, task.id, event.clientY > bounds.top + bounds.height / 2)
                  }}
                  onDrop={(event: DragEvent<HTMLLIElement>) => {
                    event.preventDefault()
                    validDrop.current = true
                  }}
                  onDragEnd={() => {
                    if (!validDrop.current && dragStartOrder.current) setTasks(dragStartOrder.current)
                    dragStartOrder.current = null
                    validDrop.current = false
                    setDraggedTaskId(null)
                  }}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('button')) return
                    setSelectedTaskId(selectedTaskId === task.id ? null : task.id)
                  }}
                >
                  <button className="check-button" type="button" aria-label={task.done ? `Mark ${task.title} as not complete` : `Complete ${task.title}`} aria-pressed={task.done} onClick={() => toggleTask(task.id)}>{task.done && <span>✓</span>}</button>
                  <button className="task-title" type="button" aria-pressed={selectedTaskId === task.id} onClick={() => setSelectedTaskId(selectedTaskId === task.id ? null : task.id)}>{task.title}</button>
                  {!task.done && <span className="task-time"><strong>{task.duration} min</strong><span>{formatTime(scheduledTasks.get(task.id)!.start)} - {formatTime(scheduledTasks.get(task.id)!.end)}</span></span>}
                  <div className="row-menu-wrap">
                    <button className="row-menu" type="button" aria-label={`More options for ${task.title}`} aria-expanded={openMenuTaskId === task.id} onClick={() => setOpenMenuTaskId(openMenuTaskId === task.id ? null : task.id)}>···</button>
                    {openMenuTaskId === task.id && <div className="task-menu" role="menu"><button type="button" role="menuitem" onClick={() => startEditing(task)}>Edit</button><button type="button" role="menuitem" className="delete-action" onClick={() => deleteTask(task)}>Delete</button></div>}
                  </div>
                </li>
              ))}
              {visibleTasks.length === 0 && <li className="empty-state">Nothing here yet. Add a task above to get started.</li>}
            </ul>
          </section>
            <section className="schedule" aria-label="Daily schedule">
              <div className="schedule-heading"><h2>Schedule</h2><span>Drag tasks to reorder</span></div>
              <div className="timeline" style={{ height: (timelineEnd - timelineStart) * pixelsPerMinute }}>
                <div className="time-axis" aria-hidden="true">
                  {Array.from({ length: (timelineEnd - timelineStart) / 60 + 1 }, (_, index) => {
                    const minute = timelineStart + index * 60
                    return <div className="time-tick" key={minute} style={{ top: 30 + index * 60 * pixelsPerMinute }}>{formatTime(minute)}</div>
                  })}
                </div>
                <div className="schedule-columns">
                  {[false, true].map((completed) => <div className={`schedule-column ${completed ? 'completed-column' : ''}`} key={String(completed)}>
                    <h3>{completed ? 'Completed' : 'To do'}</h3>
                    <div className={`schedule-lane ${completed ? 'completed-lane' : ''}`}>
                  {tasks.filter((task) => task.done === completed).map((task) => {
                    const slot = scheduledTasks.get(task.id)!
                    const height = Math.max(task.duration * pixelsPerMinute - 3, 28)
                    return <article className={`schedule-task ${task.done ? 'is-done' : ''} ${draggedTaskId === task.id ? 'is-dragging' : ''}`} key={task.id} draggable={!task.done} style={task.done ? undefined : { top: (slot.start - timelineStart) * pixelsPerMinute, height }}
                      onDragStart={(event: DragEvent<HTMLElement>) => {
                        if (task.done) { event.preventDefault(); return }
                        dragStartOrder.current = tasks
                        validDrop.current = false
                        setDraggedTaskId(task.id)
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', String(task.id))
                      }}
                      onDragOver={(event: DragEvent<HTMLElement>) => {
                        event.preventDefault()
                        const bounds = event.currentTarget.getBoundingClientRect()
                        moveTask(draggedTaskId, task.id, event.clientY > bounds.top + bounds.height / 2)
                      }}
                      onDrop={(event: DragEvent<HTMLElement>) => { event.preventDefault(); validDrop.current = true }}
                      onDragEnd={() => {
                        if (!validDrop.current && dragStartOrder.current) setTasks(dragStartOrder.current)
                        dragStartOrder.current = null
                        validDrop.current = false
                        setDraggedTaskId(null)
                      }}>
                      <strong>{task.title}</strong>{!task.done && <span>{formatTime(slot.start)}–{formatTime(slot.end)} · {task.duration} min</span>}
                    </article>
                  })}
                    </div>
                  </div>)}
                </div>
              </div>
            </section>
          </div> : <section className="about-panel" role="tabpanel"><h2>About</h2><p>Task planner by Leonid Pozamantir</p></section>}
        </div>
        </div>
      </section>
      {editingTaskId !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingTaskId(null) }}>
        <section className="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-task-heading">
          <h2 id="edit-task-heading">Edit task</h2>
          <form onSubmit={saveTaskEdit}>
            <label htmlFor="edit-task-title">Name</label>
            <input id="edit-task-title" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} required autoFocus />
            <label htmlFor="edit-task-duration">Duration (minutes)</label>
            <input id="edit-task-duration" type="number" min="1" max="1440" value={editDuration} onChange={(event) => setEditDuration(event.target.value)} required />
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setEditingTaskId(null)}>Cancel</button><button type="submit" className="add-button">Save changes</button></div>
          </form>
        </section>
      </div>}
      {deletingTaskId !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeletingTaskId(null) }}>
        <section className="edit-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-task-heading" aria-describedby="delete-task-description">
          <div className="delete-icon" aria-hidden="true">!</div>
          <h2 id="delete-task-heading">Delete this task?</h2>
          <p id="delete-task-description">“{tasks.find((task) => task.id === deletingTaskId)?.title}” will be permanently removed from your list.</p>
          <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setDeletingTaskId(null)}>Cancel</button><button type="button" className="delete-confirm-button" onClick={confirmDeleteTask}>Delete task</button></div>
        </section>
      </div>}
    </main>
  )
}

export default App
