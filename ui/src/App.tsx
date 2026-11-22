import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'

type Category = 'Personal' | 'Work' | 'Wellbeing'
type TaskFilter = 'All tasks' | 'To do' | 'Completed'

interface Task {
  id: number
  title: string
  category: Category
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
  { id: 1, title: 'Plan the week ahead', category: 'Personal', duration: 45, done: false },
  { id: 2, title: 'Reply to important emails', category: 'Work', duration: 30, done: false },
  { id: 3, title: 'Take a proper lunch break', category: 'Wellbeing', duration: 60, done: true },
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
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('Personal')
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
    setTasks((current) => [...current, { id: Date.now(), title: cleanTitle, category, duration: Number(duration), done: false }])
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

  return (
    <main className="page-shell">
      <aside className="sidebar">
        <a className="brand" href="#top" aria-label="Daymark home">
          <span className="brand-mark"><span /></span>
          <span>daymark</span>
        </a>
        <div className="sidebar-section-label">YOUR SPACE</div>
        <button className="nav-item active" type="button"><span className="nav-icon">▦</span> My tasks</button>
        <div className="sidebar-note">
          <div className="note-spark">✳</div>
          <p>Make room for what matters.</p>
          <span>One step at a time.</span>
        </div>
        <div className="sidebar-footer"><span className="avatar">L</span><span>My planner</span><span className="more">···</span></div>
      </aside>

      <section className="main-content" id="top">
        <header className="topbar"><span>My tasks</span><span className="today-label">A LITTLE PROGRESS, EVERY DAY</span></header>
        <div className="content-wrap">
          <div className="date-line">YOUR PERSONAL SPACE <span>·</span> TODAY</div>
          <h1>A clearer day<br /><em>starts here.</em></h1>
          <p className="intro">Keep track of the things you want to get done.</p>

          <section className="task-panel" aria-label="Tasks">
            <div className="panel-heading">
              <div><h2>Your tasks</h2><p>{remaining === 1 ? '1 thing' : `${remaining} things`} left to do</p></div>
              <div className="progress-ring" aria-label={`${tasks.length - remaining} of ${tasks.length} completed`}><span>{tasks.length ? Math.round((tasks.length - remaining) / tasks.length * 100) : 0}<small>%</small></span></div>
            </div>

            <form className="add-form" onSubmit={addTask}>
              <label className="sr-only" htmlFor="task-title">Task name</label>
              <span className="plus">+</span>
              <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task…" required />
              <label className="sr-only" htmlFor="task-category">Category</label>
              <select id="task-category" value={category} onChange={(event) => setCategory(event.target.value as Category)}>
                <option>Personal</option><option>Work</option><option>Wellbeing</option>
              </select>
              <label className="sr-only" htmlFor="task-duration">Estimated duration in minutes</label>
              <input id="task-duration" className="duration-input" type="number" min="1" max="1440" value={duration} onChange={(event) => setDuration(event.target.value)} aria-label="Estimated duration in minutes" required />
              <span className="duration-unit">min</span>
              <button type="submit" className="add-button">Add task <span>↗</span></button>
            </form>

            <div className="list-toolbar">
              <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
                {filters.map((item) => <button key={item} type="button" role="tab" aria-selected={filter === item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}
              </div>
              <div className="toolbar-actions"><span className="task-count">{visibleTasks.length} {visibleTasks.length === 1 ? 'TASK' : 'TASKS'}</span><button className="refresh-button" type="button" onClick={() => setScheduleStart(currentMinute())}>↻ Refresh</button></div>
            </div>

            <ul className="task-list">
              {visibleTasks.map((task) => (
                <li
                  className={`task-row ${task.done ? 'is-done' : ''} ${draggedTaskId === task.id ? 'is-dragging' : ''}`}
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
                >
                  <button className="check-button" type="button" aria-label={task.done ? `Mark ${task.title} as not complete` : `Complete ${task.title}`} aria-pressed={task.done} onClick={() => toggleTask(task.id)}>{task.done && <span>✓</span>}</button>
                  <span className="task-title">{task.title}</span>
                  {!task.done && <span className="task-time"><strong>{task.duration} min</strong><span>{formatTime(scheduledTasks.get(task.id)!.start)} - {formatTime(scheduledTasks.get(task.id)!.end)}</span></span>}
                  <span className={`category category-${task.category.toLowerCase()}`}>{task.category}</span>
                  <span className="row-menu" aria-hidden="true">⠿</span>
                </li>
              ))}
              {visibleTasks.length === 0 && <li className="empty-state">Nothing here yet. Add a task above to get started.</li>}
            </ul>
            <div className="panel-foot"><span className="foot-dot" /> A small step still moves you forward.</div>
          </section>
          <footer className="page-footer">MADE FOR YOUR EVERYDAY <span>✳</span></footer>
        </div>
      </section>
    </main>
  )
}

export default App
