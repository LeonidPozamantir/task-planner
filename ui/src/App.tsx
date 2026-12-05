import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'

type TaskFilter = 'All tasks' | 'To do' | 'Completed'
type AppTab = 'Current plan' | 'Templates' | 'Collections' | 'About'
type PlanView = 'List' | 'Schedule'

interface Task {
  id: number
  title: string
  plannedTime: number
  remainingTime: number
  done: boolean
  plannedStart?: number
  plannedEnd?: number
}

interface ScheduledTask {
  start: number
  end: number
}

interface TemplateTask {
  id: number
  title: string
  plannedTime: number
}

interface NamedItem {
  id: string
  name: string
}

interface SavedTemplate extends NamedItem {
  tasks: TemplateTask[]
  startTime?: number | null
}

interface SavedCollection extends NamedItem {
  tasks: TemplateTask[]
}

interface SavedPlan {
  tasks: Task[]
  startTime?: number | null
}

function currentMinute() {
  const now = new Date()
  return now.getHours() * 60 + now.getMinutes()
}

function formatTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`
}

function parseTime(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function sameTaskOrder(left: Task[], right: Task[]): boolean {
  return left.length === right.length && left.every((task, index) => task.id === right[index]?.id)
}

const filters: TaskFilter[] = ['All tasks', 'To do', 'Completed']
const durationPresets = [15, 30, 45, 60, 90, 120]

async function fetchSavedPlan(): Promise<SavedPlan | null> {
  const response = await fetch('/api/plan')
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Load failed with status ${response.status}`)
  const plan: unknown = await response.json()
  if (!plan || typeof plan !== 'object' || !('tasks' in plan) || !Array.isArray(plan.tasks)) {
    throw new Error('Saved plan has an invalid format')
  }
  return plan as SavedPlan
}

async function fetchTemplateNames(): Promise<NamedItem[]> {
  const response = await fetch('/api/templates')
  if (!response.ok) throw new Error(`Load failed with status ${response.status}`)
  const templates: unknown = await response.json()
  if (!Array.isArray(templates) || !templates.every((template) => template && typeof template === 'object' && 'id' in template && typeof template.id === 'string' && 'name' in template && typeof template.name === 'string')) {
    throw new Error('Templates have an invalid format')
  }
  return templates as NamedItem[]
}

async function fetchTemplate(id: string): Promise<SavedTemplate> {
  const response = await fetch(`/api/templates/id/${encodeURIComponent(id)}`)
  if (response.status === 404) throw new Error('Template not found')
  if (!response.ok) throw new Error(`Load failed with status ${response.status}`)
  const template: unknown = await response.json()
  if (!template || typeof template !== 'object' || !('tasks' in template) || !Array.isArray(template.tasks)) {
    throw new Error('Template has an invalid format')
  }
  return template as SavedTemplate
}

async function fetchCollectionNames(): Promise<NamedItem[]> {
  const response = await fetch('/api/collections')
  if (!response.ok) throw new Error(`Load failed with status ${response.status}`)
  const collections: unknown = await response.json()
  if (!Array.isArray(collections) || !collections.every((collection) => collection && typeof collection === 'object' && 'id' in collection && typeof collection.id === 'string' && 'name' in collection && typeof collection.name === 'string')) {
    throw new Error('Collections have an invalid format')
  }
  return collections as NamedItem[]
}

async function fetchCollection(id: string): Promise<SavedCollection> {
  const response = await fetch(`/api/collections/id/${encodeURIComponent(id)}`)
  if (response.status === 404) throw new Error('Collection not found')
  if (!response.ok) throw new Error(`Load failed with status ${response.status}`)
  const collection: unknown = await response.json()
  if (!collection || typeof collection !== 'object' || !('tasks' in collection) || !Array.isArray(collection.tasks)) {
    throw new Error('Collection has an invalid format')
  }
  return collection as SavedCollection
}

function templatePayload(name: string, tasks: Task[], startTime: number | null): Omit<SavedTemplate, 'id'> {
  return {
    name,
    tasks: tasks.map(({ id, title, plannedTime }) => ({ id, title, plannedTime })),
    ...(startTime !== null ? { startTime } : {}),
  }
}

function collectionPayload(name: string, tasks: Task[]): Omit<SavedCollection, 'id'> {
  return { name, tasks: tasks.map(({ id, title, plannedTime }) => ({ id, title, plannedTime })) }
}

function tasksFromTemplate(template: SavedTemplate): Task[] {
  return template.tasks.map(({ id, title, plannedTime }) => ({
    id,
    title,
    plannedTime,
    remainingTime: plannedTime,
    done: false,
  }))
}

function tasksFromCollection(collection: SavedCollection): Task[] {
  return collection.tasks.map(({ id, title, plannedTime }) => ({
    id,
    title,
    plannedTime,
    remainingTime: plannedTime,
    done: false,
  }))
}

function App() {
  const [planTasks, setPlanTasks] = useState<Task[]>([])
  const [templateTasks, setTemplateTasks] = useState<Task[]>([])
  const [collectionTasks, setCollectionTasks] = useState<Task[]>([])
  const [filter, setFilter] = useState<TaskFilter>('All tasks')
  const [planView, setPlanView] = useState<PlanView>('List')
  const [activeTab, setActiveTab] = useState<AppTab>('Current plan')
  const [title, setTitle] = useState('')
  const [openListMenuTaskId, setOpenListMenuTaskId] = useState<number | null>(null)
  const [openScheduleMenuTaskId, setOpenScheduleMenuTaskId] = useState<number | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null)
  const [editingTaskIsTemplate, setEditingTaskIsTemplate] = useState(false)
  const [editingTaskIsCollection, setEditingTaskIsCollection] = useState(false)
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null)
  const [deletingTaskIsTemplate, setDeletingTaskIsTemplate] = useState(false)
  const [deletingTaskIsCollection, setDeletingTaskIsCollection] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editPlannedTime, setEditPlannedTime] = useState('')
  const [editRemainingTime, setEditRemainingTime] = useState('')
  const [plannedTime, setPlannedTime] = useState('30')
  const [durationMenuOpen, setDurationMenuOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [templates, setTemplates] = useState<NamedItem[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [templateNameDialog, setTemplateNameDialog] = useState<'current-plan' | 'new-template' | 'copy-template' | 'rename-template' | null>(null)
  const [templateNameInput, setTemplateNameInput] = useState('')
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [templatePickerSelection, setTemplatePickerSelection] = useState('')
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null)
  const [collections, setCollections] = useState<NamedItem[]>([])
  const [selectedCollectionId, setSelectedCollectionId] = useState('')
  const [collectionNameDialog, setCollectionNameDialog] = useState<'new' | 'rename' | 'copy' | null>(null)
  const [collectionNameInput, setCollectionNameInput] = useState('')
  const [deletingCollectionId, setDeletingCollectionId] = useState<string | null>(null)
  const [movingTask, setMovingTask] = useState<{ task: Task; source: 'plan' | 'collection' } | null>(null)
  const [moveCollectionSelection, setMoveCollectionSelection] = useState('')
  const [scheduleStart, setScheduleStart] = useState(currentMinute)
  const [planStartTime, setPlanStartTime] = useState<number | null>(null)
  const [templateStartTime, setTemplateStartTime] = useState<number | null>(null)
  const [draggedTaskId, setDraggedTaskId] = useState<number | null>(null)
  const dragStartOrder = useRef<Task[] | null>(null)
  const validDrop = useRef(false)
  const durationControlRef = useRef<HTMLDivElement>(null)
  const selectedTemplateName = templates.find((template) => template.id === selectedTemplateId)?.name ?? ''
  const selectedCollectionName = collections.find((collection) => collection.id === selectedCollectionId)?.name ?? ''
  const deletingTemplateName = templates.find((template) => template.id === deletingTemplateId)?.name ?? ''
  const deletingCollectionName = collections.find((collection) => collection.id === deletingCollectionId)?.name ?? ''
  const tasks = activeTab === 'Templates' ? templateTasks : activeTab === 'Collections' ? collectionTasks : planTasks
  const selectedStartTime = activeTab === 'Templates' ? templateStartTime : planStartTime
  const setSelectedStartTime = activeTab === 'Templates' ? setTemplateStartTime : setPlanStartTime
  const effectiveScheduleStart = selectedStartTime ?? scheduleStart

  function setTasks(nextTasks: Task[] | ((current: Task[]) => Task[])) {
    const setter = activeTab === 'Templates' ? setTemplateTasks : activeTab === 'Collections' ? setCollectionTasks : setPlanTasks
    setter(nextTasks)
  }

  useEffect(() => {
    let active = true
    fetchSavedPlan().then((savedPlan) => {
      if (active && savedPlan) {
        setPlanTasks(savedPlan.tasks)
        setPlanStartTime(savedPlan.startTime ?? null)
        setScheduleStart(currentMinute())
      }
    }).catch(() => {
      // Keep the starter plan available if the backend cannot be reached.
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!saveStatus) return
    const timeoutId = window.setTimeout(() => setSaveStatus(''), 3000)
    return () => window.clearTimeout(timeoutId)
  }, [saveStatus])

  useEffect(() => {
    if (!durationMenuOpen) return

    function closeDurationMenu(event: MouseEvent) {
      if (event.target instanceof Node && !durationControlRef.current?.contains(event.target)) {
        setDurationMenuOpen(false)
      }
    }
    function closeDurationMenuOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setDurationMenuOpen(false)
    }

    document.addEventListener('mousedown', closeDurationMenu)
    document.addEventListener('keydown', closeDurationMenuOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeDurationMenu)
      document.removeEventListener('keydown', closeDurationMenuOnEscape)
    }
  }, [durationMenuOpen])

  useEffect(() => {
    if (openListMenuTaskId === null && openScheduleMenuTaskId === null) return

    function closeTaskMenus(event: MouseEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.row-menu-wrap')) {
        setOpenListMenuTaskId(null)
        setOpenScheduleMenuTaskId(null)
      }
    }
    function closeTaskMenusOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenListMenuTaskId(null)
        setOpenScheduleMenuTaskId(null)
      }
    }

    document.addEventListener('mousedown', closeTaskMenus)
    document.addEventListener('keydown', closeTaskMenusOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeTaskMenus)
      document.removeEventListener('keydown', closeTaskMenusOnEscape)
    }
  }, [openListMenuTaskId, openScheduleMenuTaskId])

  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (activeTab === 'Templates' || activeTab === 'Collections') return true
    if (filter === 'To do') return !task.done
    if (filter === 'Completed') return task.done
    return true
  }), [tasks, filter, activeTab])

  const remaining = tasks.filter((task) => !task.done).length
  const totalPlannedTime = tasks.reduce((total, task) => total + task.plannedTime, 0)
  const completedPlannedTime = tasks.reduce((total, task) => total + (task.done ? task.plannedTime : Math.max(task.plannedTime - task.remainingTime, 0)), 0)
  const completionPercent = totalPlannedTime ? Math.round(completedPlannedTime / totalPlannedTime * 100) : 0
  const displayedTaskCount = planView === 'List' ? visibleTasks.length : tasks.length
  let nextStart = effectiveScheduleStart
  const scheduledTasks = new Map<number, ScheduledTask>()
  tasks.forEach((task) => {
    const start = task.done && task.plannedStart != null ? task.plannedStart : nextStart
    const end = task.done && task.plannedEnd != null ? task.plannedEnd : start + task.remainingTime
    scheduledTasks.set(task.id, { start, end })
    if (!task.done) nextStart = end
  })

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    const taskPlannedTime = Number(plannedTime)
    setTasks((current) => [...current, { id: Date.now(), title: cleanTitle, plannedTime: taskPlannedTime, remainingTime: taskPlannedTime, done: false }])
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
      if (sameTaskOrder(current, next)) return current
      return next
    })
  }

  function refreshSchedule() {
    setScheduleStart(currentMinute())
  }

  function startEditing(task: Task) {
    setEditTitle(task.title)
    setEditPlannedTime(String(task.plannedTime))
    setEditRemainingTime(String(task.remainingTime))
    setEditingTaskId(task.id)
    setEditingTaskIsTemplate(activeTab === 'Templates')
    setEditingTaskIsCollection(activeTab === 'Collections')
    setOpenListMenuTaskId(null)
    setOpenScheduleMenuTaskId(null)
  }

  function saveTaskEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = editTitle.trim()
    const cleanPlannedTime = Number(editPlannedTime)
    const enteredRemainingTime = Number(editRemainingTime)
    const cleanRemainingTime = Math.min(enteredRemainingTime, cleanPlannedTime)
    const isTemplate = editingTaskIsTemplate
    const isCollection = editingTaskIsCollection
    if (!cleanTitle || !Number.isFinite(cleanPlannedTime) || cleanPlannedTime < 1 || cleanPlannedTime > 1440 || (!isTemplate && !isCollection && (!Number.isFinite(cleanRemainingTime) || cleanRemainingTime < 0 || cleanRemainingTime > 1440))) return
    const setter = isTemplate ? setTemplateTasks : isCollection ? setCollectionTasks : setPlanTasks
    setter((current) => current.map((task) => task.id === editingTaskId
      ? { ...task, title: cleanTitle, plannedTime: cleanPlannedTime, remainingTime: isTemplate ? cleanPlannedTime : cleanRemainingTime, done: isTemplate ? false : task.done, plannedStart: undefined, plannedEnd: undefined }
      : task))
    setScheduleStart(currentMinute())
    setEditingTaskId(null)
  }

  function deleteTask(task: Task) {
    setOpenListMenuTaskId(null)
    setOpenScheduleMenuTaskId(null)
    setDeletingTaskId(task.id)
    setDeletingTaskIsTemplate(activeTab === 'Templates')
    setDeletingTaskIsCollection(activeTab === 'Collections')
  }

  function confirmDeleteTask() {
    if (deletingTaskId === null) return
    const setter = deletingTaskIsTemplate ? setTemplateTasks : deletingTaskIsCollection ? setCollectionTasks : setPlanTasks
    setter((current) => current.filter((item) => item.id !== deletingTaskId))
    setScheduleStart(currentMinute())
    setDeletingTaskId(null)
  }

  async function savePlan() {
    setIsSaving(true)
    setSaveStatus('Saving…')
    try {
      const response = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks: planTasks, startTime: planStartTime }),
      })
      if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
      setSaveStatus('Plan saved')
    } catch {
      setSaveStatus('Could not save plan')
    } finally {
      setIsSaving(false)
    }
  }

  async function loadPlan() {
    setIsLoading(true)
    setSaveStatus('Loading…')
    try {
      const savedPlan = await fetchSavedPlan()
      if (!savedPlan) {
        setSaveStatus('No saved plan found')
        return
      }
      setPlanTasks(savedPlan.tasks)
      setPlanStartTime(savedPlan.startTime ?? null)
      setScheduleStart(currentMinute())
      setSaveStatus('Plan loaded')
    } catch {
      setSaveStatus('Could not load plan')
    } finally {
      setIsLoading(false)
    }
  }

  async function refreshTemplateNames() {
    try {
      setTemplates(await fetchTemplateNames())
    } catch {
      setSaveStatus('Could not load templates')
    }
  }

  async function openTemplatePicker() {
    setIsLoading(true)
    setSaveStatus('Loading templates…')
    try {
      const items = await fetchTemplateNames()
      setTemplates(items)
      if (items.length === 0) {
        setSaveStatus('No templates saved yet')
        return
      }
      setTemplatePickerSelection(items[0].id)
      setTemplatePickerOpen(true)
      setSaveStatus('')
    } catch {
      setSaveStatus('Could not load templates')
    } finally {
      setIsLoading(false)
    }
  }

  async function initializePlanFromTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!templatePickerSelection) return
    setIsLoading(true)
    setSaveStatus('Loading template…')
    try {
      const template = await fetchTemplate(templatePickerSelection)
      setPlanTasks(tasksFromTemplate(template))
      setPlanStartTime(template.startTime ?? null)
      setScheduleStart(currentMinute())
      setTemplatePickerOpen(false)
      setSaveStatus(`Plan initialized from “${template.name}”`)
    } catch {
      setSaveStatus('Could not load template')
    } finally {
      setIsLoading(false)
    }
  }

  function openTemplateNameDialog(mode: 'current-plan' | 'new-template' | 'copy-template' | 'rename-template') {
    setTemplateNameInput(mode === 'rename-template' ? selectedTemplateName : '')
    setTemplateNameDialog(mode)
  }

  async function createTemplate(name: string, sourceTasks: Task[], startTime: number | null): Promise<SavedTemplate> {
    const response = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(templatePayload(name, sourceTasks, startTime)),
    })
    if (response.status === 409) throw new Error('Could not save template: a template with this name already exists')
    if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
    return response.json() as Promise<SavedTemplate>
  }

  async function submitTemplateName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanName = templateNameInput.trim()
    if (!cleanName || !templateNameDialog) return
    setIsSaving(true)
    setSaveStatus('Saving template…')
    try {
      const isCurrentPlan = templateNameDialog === 'current-plan'
      const isRename = templateNameDialog === 'rename-template'
      if (isRename) {
        const response = await fetch(`/api/templates/id/${encodeURIComponent(selectedTemplateId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: selectedTemplateId, ...templatePayload(cleanName, templateTasks, templateStartTime) }),
        })
        if (response.status === 409) throw new Error(`A template named “${cleanName}” already exists`)
        if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
        setTemplates((current) => current.map((template) => template.id === selectedTemplateId ? { ...template, name: cleanName } : template))
      } else {
        const created = await createTemplate(cleanName, isCurrentPlan ? planTasks : templateTasks, isCurrentPlan ? planStartTime : templateStartTime)
        setTemplates((current) => [...current, { id: created.id, name: created.name }])
        if (!isCurrentPlan) setSelectedTemplateId(created.id)
      }
      setTemplateNameDialog(null)
      setSaveStatus(isRename ? `Template renamed to “${cleanName}”` : `Template “${cleanName}” saved`)
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : 'Could not save template')
    } finally {
      setIsSaving(false)
    }
  }

  async function saveSelectedTemplate() {
    if (!selectedTemplateId) {
      openTemplateNameDialog('new-template')
      return
    }
    setIsSaving(true)
    setSaveStatus('Saving template…')
    try {
      const response = await fetch(`/api/templates/id/${encodeURIComponent(selectedTemplateId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedTemplateId, ...templatePayload(selectedTemplateName, templateTasks, templateStartTime) }),
      })
      if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
      setSaveStatus(`Template “${selectedTemplateName}” saved`)
    } catch {
      setSaveStatus('Could not save template')
    } finally {
      setIsSaving(false)
    }
  }

  async function selectTemplate(id: string) {
    if (!id) {
      setSelectedTemplateId('')
      setTemplateTasks([])
      setTemplateStartTime(null)
      return
    }
    setIsLoading(true)
    setSaveStatus('Loading template…')
    try {
      const template = await fetchTemplate(id)
      setSelectedTemplateId(template.id)
      setTemplateTasks(tasksFromTemplate(template))
      setTemplateStartTime(template.startTime ?? null)
      setScheduleStart(currentMinute())
      setSaveStatus(`Template “${template.name}” loaded`)
    } catch {
      setSaveStatus('Could not load template')
    } finally {
      setIsLoading(false)
    }
  }

  async function confirmDeleteTemplate() {
    if (!deletingTemplateId) return
    const id = deletingTemplateId
    const name = deletingTemplateName
    setIsSaving(true)
    setSaveStatus('Deleting template…')
    try {
      const response = await fetch(`/api/templates/id/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Delete failed with status ${response.status}`)
      setTemplates((current) => current.filter((template) => template.id !== id))
      if (selectedTemplateId === id) {
        setSelectedTemplateId('')
        setTemplateTasks([])
        setTemplateStartTime(null)
      }
      setDeletingTemplateId(null)
      setSaveStatus(`Template “${name}” deleted`)
    } catch {
      setSaveStatus('Could not delete template')
    } finally {
      setIsSaving(false)
    }
  }

  function startNewTemplate() {
    setSelectedTemplateId('')
    setTemplateTasks([])
    setTemplateStartTime(null)
    setScheduleStart(currentMinute())
    setSaveStatus('New template')
  }

  async function refreshCollectionNames() {
    try {
      setCollections(await fetchCollectionNames())
    } catch {
      setSaveStatus('Could not load collections')
    }
  }

  async function selectCollection(id: string) {
    if (!id) {
      setSelectedCollectionId('')
      setCollectionTasks([])
      return
    }
    setIsLoading(true)
    setSaveStatus('Loading collection…')
    try {
      const collection = await fetchCollection(id)
      setSelectedCollectionId(collection.id)
      setCollectionTasks(tasksFromCollection(collection))
      setSaveStatus(`Collection “${collection.name}” loaded`)
    } catch {
      setSaveStatus('Could not load collection')
    } finally {
      setIsLoading(false)
    }
  }

  function startNewCollection() {
    setSelectedCollectionId('')
    setCollectionTasks([])
    setSaveStatus('New collection')
  }

  function openCollectionNameDialog(mode: 'new' | 'rename' | 'copy') {
    setCollectionNameInput(mode === 'rename' ? selectedCollectionName : '')
    setCollectionNameDialog(mode)
  }

  async function saveSelectedCollection() {
    if (!selectedCollectionId) {
      openCollectionNameDialog('new')
      return
    }
    setIsSaving(true)
    setSaveStatus('Saving collection…')
    try {
      const response = await fetch(`/api/collections/id/${encodeURIComponent(selectedCollectionId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedCollectionId, ...collectionPayload(selectedCollectionName, collectionTasks) }),
      })
      if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
      setSaveStatus(`Collection “${selectedCollectionName}” saved`)
    } catch {
      setSaveStatus('Could not save collection')
    } finally {
      setIsSaving(false)
    }
  }

  async function submitCollectionName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanName = collectionNameInput.trim()
    if (!cleanName || !collectionNameDialog) return
    setIsSaving(true)
    setSaveStatus(collectionNameDialog === 'rename' ? 'Renaming collection…' : 'Saving collection…')
    try {
      const isRename = collectionNameDialog === 'rename'
      let nextTaskId = Math.max(Date.now(), ...collectionTasks.map((task) => task.id + 1))
      const tasksToSave = collectionNameDialog === 'copy'
        ? collectionTasks.map((task) => ({ ...task, id: nextTaskId++ }))
        : collectionTasks
      const sourceId = isRename ? selectedCollectionId : ''
      const response = await fetch(isRename ? `/api/collections/id/${encodeURIComponent(sourceId)}` : '/api/collections', {
        method: isRename ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isRename
          ? { id: sourceId, ...collectionPayload(cleanName, tasksToSave) }
          : collectionPayload(cleanName, tasksToSave)),
      })
      if (response.status === 409) throw new Error(`A collection named “${cleanName}” already exists`)
      if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
      if (isRename) {
        setCollections((current) => current.map((collection) => collection.id === sourceId ? { ...collection, name: cleanName } : collection))
        setSelectedCollectionId(sourceId)
      } else {
        const created = await response.json() as SavedCollection
        setCollections((current) => [...current, { id: created.id, name: created.name }])
        setSelectedCollectionId(created.id)
      }
      setCollectionTasks(tasksToSave)
      setCollectionNameDialog(null)
      setSaveStatus(isRename ? `Collection renamed to “${cleanName}”` : `Collection “${cleanName}” saved`)
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : 'Could not save collection')
    } finally {
      setIsSaving(false)
    }
  }

  async function confirmDeleteCollection() {
    if (!deletingCollectionId) return
    const id = deletingCollectionId
    const name = deletingCollectionName
    setIsSaving(true)
    setSaveStatus('Deleting collection…')
    try {
      const response = await fetch(`/api/collections/id/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Delete failed with status ${response.status}`)
      setCollections((current) => current.filter((collection) => collection.id !== id))
      if (selectedCollectionId === id) {
        setSelectedCollectionId('')
        setCollectionTasks([])
      }
      setDeletingCollectionId(null)
      setSaveStatus(`Collection “${name}” deleted`)
    } catch {
      setSaveStatus('Could not delete collection')
    } finally {
      setIsSaving(false)
    }
  }

  async function openMoveToCollection(task: Task) {
    const source = activeTab === 'Collections' ? 'collection' : 'plan'
    if (source === 'collection' && !selectedCollectionId) {
      setSaveStatus('Save this collection before moving a task')
      return
    }
    const items = collections.length ? collections : await fetchCollectionNames().catch(() => [])
    setCollections(items)
    const choices = source === 'collection' ? items.filter((collection) => collection.id !== selectedCollectionId) : items
    if (!choices.length) {
      setSaveStatus(source === 'collection' ? 'Create another collection to move this task' : 'Create a collection to move this task into')
      return
    }
    setMovingTask({ task, source })
    setMoveCollectionSelection(choices[0].id)
  }

  async function submitMoveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!movingTask || !moveCollectionSelection) return
    setIsSaving(true)
    setSaveStatus('Moving task…')
    try {
      let response: Response
      if (movingTask.source === 'collection') {
        const sourceId = selectedCollectionId
        const saveResponse = await fetch(`/api/collections/id/${encodeURIComponent(sourceId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: sourceId, ...collectionPayload(selectedCollectionName, collectionTasks) }),
        })
        if (!saveResponse.ok) throw new Error('Could not save the source collection')
        response = await fetch('/api/collections/move', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceCollectionId: sourceId, targetCollectionId: moveCollectionSelection, taskId: movingTask.task.id }),
        })
      } else {
        response = await fetch(`/api/collections/id/${encodeURIComponent(moveCollectionSelection)}/tasks/${movingTask.task.id}/move-from-plan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tasks: planTasks, startTime: planStartTime }),
        })
      }
      if (!response.ok) throw new Error(`Move failed with status ${response.status}`)
      if (movingTask.source === 'collection') {
        setCollectionTasks((current) => current.filter((task) => task.id !== movingTask.task.id))
      } else {
        setPlanTasks((current) => current.filter((task) => task.id !== movingTask.task.id))
      }
      setMovingTask(null)
      const targetName = collections.find((collection) => collection.id === moveCollectionSelection)?.name ?? 'collection'
      setSaveStatus(`“${movingTask.task.title}” moved to “${targetName}”`)
    } catch (error) {
      setSaveStatus(error instanceof Error ? error.message : 'Could not move task')
    } finally {
      setIsSaving(false)
    }
  }

  async function addToCurrentPlan(task: Task) {
    const newId = Math.max(Date.now(), ...planTasks.map((planTask) => planTask.id + 1))
    const addedTask: Task = { id: newId, title: task.title, plannedTime: task.plannedTime, remainingTime: task.plannedTime, done: false }
    const nextTasks = [...planTasks, addedTask]
    setIsSaving(true)
    setSaveStatus('Adding task to current plan…')
    try {
      const response = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks: nextTasks, startTime: planStartTime }),
      })
      if (!response.ok) throw new Error(`Save failed with status ${response.status}`)
      setPlanTasks(nextTasks)
      setSaveStatus(`“${task.title}” added to current plan`)
    } catch {
      setSaveStatus('Could not add task to current plan')
    } finally {
      setIsSaving(false)
    }
  }

  function changeTab(tab: AppTab) {
    setActiveTab(tab)
    if (tab === 'Templates') void refreshTemplateNames()
    if (tab === 'Collections') void refreshCollectionNames()
  }

  const timelineStart = Math.floor(effectiveScheduleStart / 60) * 60
  const timelineEnd = Math.ceil((Math.max(nextStart, effectiveScheduleStart + 60) + 60) / 60) * 60
  const pixelsPerMinute = 1.25
  const scheduledHeight = (timelineEnd - timelineStart) * pixelsPerMinute
  const completedHeight = tasks.filter((task) => task.done).length * 49 + 45
  const timelineHeight = Math.max(scheduledHeight, completedHeight, 180)

  return (
    <main className="page-shell">
      <section className="main-content" id="top">
        <div className="content-wrap">

          <div className="planner-layout">
          <nav className="side-panel" aria-label="Main sections">
            <div className="side-panel-title">Task planner</div>
            <div className="side-panel-tabs" role="tablist" aria-label="Planner sections">
              {(['Current plan', 'Templates', 'Collections', 'About'] as AppTab[]).map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'selected' : ''} onClick={() => changeTab(tab)}>{tab}</button>)}
            </div>
          </nav>
          {activeTab !== 'About' ? <div className={`plan-workspace ${activeTab === 'Templates' ? 'templates-workspace' : activeTab === 'Collections' ? 'collections-workspace' : ''}`}>
          {activeTab === 'Templates' && <div className="template-toolbar">
            <label className="sr-only" htmlFor="template-select">Select a template</label>
            <select id="template-select" value={selectedTemplateId} onChange={(event) => void selectTemplate(event.target.value)} disabled={isLoading || isSaving}>
              <option value="" disabled>{templates.length ? 'Choose a template…' : 'No saved templates'}</option>
              {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
            <div className="template-action-buttons">
              <button className="save-button" type="button" onClick={startNewTemplate} disabled={isSaving || isLoading}>New</button>
              <button className="save-button" type="button" onClick={saveSelectedTemplate} disabled={isSaving || isLoading}>{isSaving ? 'Saving…' : 'Save'}</button>
              <button className="save-button" type="button" onClick={() => openTemplateNameDialog('copy-template')} disabled={isSaving || isLoading}>Save as</button>
              <button className="save-button" type="button" onClick={() => openTemplateNameDialog('rename-template')} disabled={!selectedTemplateId || isSaving || isLoading}>Rename</button>
              <button className="delete-template-button" type="button" onClick={() => selectedTemplateId && setDeletingTemplateId(selectedTemplateId)} disabled={!selectedTemplateId || isSaving || isLoading}>Delete</button>
            </div>
          </div>}
          {activeTab === 'Collections' && <div className="template-toolbar collection-toolbar">
            <label className="sr-only" htmlFor="collection-select">Select a collection</label>
            <select id="collection-select" value={selectedCollectionId} onChange={(event) => void selectCollection(event.target.value)} disabled={isLoading || isSaving}>
              <option value="" disabled>{collections.length ? 'Choose a collection…' : 'No saved collections'}</option>
              {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
            </select>
            <div className="template-action-buttons">
              <button className="save-button" type="button" onClick={startNewCollection} disabled={isSaving || isLoading}>New</button>
              <button className="save-button" type="button" onClick={() => void saveSelectedCollection()} disabled={isSaving || isLoading}>{isSaving ? 'Saving…' : 'Save'}</button>
              <button className="save-button" type="button" onClick={() => openCollectionNameDialog('rename')} disabled={!selectedCollectionId || isSaving || isLoading}>Rename</button>
              <button className="save-button" type="button" onClick={() => openCollectionNameDialog('copy')} disabled={!selectedCollectionId || isSaving || isLoading}>Save as</button>
              <button className="delete-template-button" type="button" onClick={() => selectedCollectionId && setDeletingCollectionId(selectedCollectionId)} disabled={!selectedCollectionId || isSaving || isLoading}>Delete</button>
            </div>
          </div>}
          {activeTab !== 'Collections' && <div className="view-switch" role="tablist" aria-label="Task view">
            {(['List', 'Schedule'] as PlanView[]).map((view) => <button key={view} type="button" role="tab" aria-selected={planView === view} className={planView === view ? 'selected' : ''} onClick={() => setPlanView(view)}>{view}</button>)}
          </div>}
          <section className="task-panel" aria-label="Your tasks">
            <div className="panel-heading">
              <div><h2>{activeTab === 'Templates' ? (selectedTemplateName || 'New template') : activeTab === 'Collections' ? (selectedCollectionName || 'New collection') : 'Your tasks'}</h2><p>{activeTab === 'Templates' ? 'Set the initial duration for each task' : activeTab === 'Collections' ? 'A set of tasks with planned durations' : `${remaining === 1 ? '1 thing' : `${remaining} things`} left to do`}</p></div>
              {activeTab === 'Current plan' && <div className="progress-ring" style={{ background: `conic-gradient(#78947c ${completionPercent}%, #f4f8f2 0)` }} aria-label={`${completionPercent}% of planned time completed`}><span>{completionPercent}<small>%</small></span></div>}
            </div>

            <form className="add-form" onSubmit={addTask}>
              <label className="sr-only" htmlFor="task-title">Task name</label>
              <span className="plus">+</span>
              <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task…" autoComplete="off" required />
              <div className="duration-control" ref={durationControlRef}>
                <label className="sr-only" htmlFor="task-planned-time">Planned time in minutes</label>
                <input id="task-planned-time" className="duration-input" type="number" min="1" max="1440" value={plannedTime} onChange={(event) => setPlannedTime(event.target.value)} aria-label="Planned time in minutes" required />
                <button className="duration-toggle" type="button" aria-label="Show suggested durations" aria-expanded={durationMenuOpen} onClick={() => setDurationMenuOpen(!durationMenuOpen)}>⌄</button>
                {durationMenuOpen && <div className="duration-menu" role="listbox" aria-label="Suggested durations">{durationPresets.map((minutes) => <button key={minutes} type="button" role="option" aria-selected={plannedTime === String(minutes)} onClick={() => { setPlannedTime(String(minutes)); setDurationMenuOpen(false) }}>{minutes} min</button>)}</div>}
              </div>
              <span className="duration-unit">min</span>
              <button type="submit" className="add-button">Add task <span>↗</span></button>
            </form>

            <div className="list-toolbar">
              {planView === 'List' && activeTab === 'Current plan' && <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
                {filters.map((item) => <button key={item} type="button" role="tab" aria-selected={filter === item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}
              </div>}
              {planView === 'Schedule' && activeTab !== 'Collections' && <div className="schedule-heading"><h2>Schedule</h2><span>Drag tasks to reorder</span></div>}
              <div className={`toolbar-actions ${planView === 'Schedule' ? 'schedule-toolbar-actions' : ''}`}><span className="task-count">{displayedTaskCount} {displayedTaskCount === 1 ? 'TASK' : 'TASKS'}</span>{activeTab !== 'Collections' && <button className="refresh-button" type="button" onClick={refreshSchedule}>↻ Refresh</button>}</div>
            </div>
            {activeTab !== 'Collections' && <div className="start-time-control">
              <label className="start-time-toggle">
                <input type="checkbox" checked={selectedStartTime !== null} onChange={(event) => setSelectedStartTime(event.target.checked ? (selectedStartTime ?? currentMinute()) : null)} />
                <span>Set start time</span>
              </label>
              {selectedStartTime !== null && <label className="start-time-value"><span>Starts at</span><input type="time" aria-label={activeTab === 'Templates' ? 'Template start time' : 'Plan start time'} value={formatTime(selectedStartTime)} onChange={(event) => setSelectedStartTime(event.target.value ? parseTime(event.target.value) : null)} /></label>}
            </div>}

            {(planView === 'List' || activeTab === 'Collections') && <ul className="task-list">
              {visibleTasks.map((task) => (
                <li
                  className={`task-row ${activeTab === 'Collections' ? 'collection-task-row' : ''} ${task.done ? 'is-done' : ''} ${draggedTaskId === task.id ? 'is-dragging' : ''}`}
                  key={task.id}
                  draggable={activeTab !== 'Collections'}
                  onDragStart={(event: DragEvent<HTMLLIElement>) => {
                    if (activeTab === 'Collections') { event.preventDefault(); return }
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
                    const droppedOnTask = Boolean(validDrop.current && dragStartOrder.current)
                    if (!validDrop.current && dragStartOrder.current) setTasks(dragStartOrder.current)
                    if (droppedOnTask) refreshSchedule()
                    dragStartOrder.current = null
                    validDrop.current = false
                    setDraggedTaskId(null)
                  }}
                >
                  {activeTab === 'Current plan' && <button className="check-button" type="button" aria-label={task.done ? `Mark ${task.title} as not complete` : `Complete ${task.title}`} aria-pressed={task.done} onClick={() => toggleTask(task.id)}>{task.done && <span>✓</span>}</button>}
                  <span className="task-title">{task.title}</span>
                  {!task.done && <span className="task-time"><strong>{activeTab === 'Templates' || activeTab === 'Collections' ? `${task.plannedTime} min` : `${task.remainingTime}/${task.plannedTime} min`}</strong>{activeTab !== 'Collections' && <span>{formatTime(scheduledTasks.get(task.id)!.start)} - {formatTime(scheduledTasks.get(task.id)!.end)}</span>}</span>}
                  <div className="task-actions" aria-label={`Actions for ${task.title}`}>
                    {activeTab === 'Collections' && <button className="task-icon-button" type="button" aria-label="Add to current plan" title="Add to current plan" onClick={() => void addToCurrentPlan(task)} disabled={isSaving || isLoading}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h10M4 9.5h7M4 13.5h6M16.5 13v7M13 16.5h7" /></svg></button>}
                    {activeTab === 'Collections' && <button className="task-icon-button" type="button" aria-label="Move to collection" title="Move to collection" onClick={() => void openMoveToCollection(task)} disabled={isSaving || isLoading || !selectedCollectionId}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5h6.2l2 2H20v9H3.5zM3.5 7.5v-2h6.2l2 2M8 14h8M13 11l3 3-3 3" /></svg></button>}
                    <button className="task-icon-button" type="button" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => startEditing(task)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" /></svg></button>
                    <button className="task-icon-button delete-action" type="button" aria-label={`Delete ${task.title}`} title="Delete" onClick={() => deleteTask(task)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
                    <div className="row-menu-wrap"><button className="row-menu" type="button" aria-label={`More options for ${task.title}`} aria-expanded={openListMenuTaskId === task.id} onClick={() => setOpenListMenuTaskId(openListMenuTaskId === task.id ? null : task.id)}>···</button>
                      {openListMenuTaskId === task.id && <div className="task-menu" role="menu">
                        {activeTab === 'Collections' && <><button type="button" role="menuitem" onClick={() => { setOpenListMenuTaskId(null); void addToCurrentPlan(task) }}>Add to current plan</button><button type="button" role="menuitem" onClick={() => { setOpenListMenuTaskId(null); void openMoveToCollection(task) }}>Move to collection</button></>}
                        <button type="button" role="menuitem" onClick={() => startEditing(task)}>Edit</button><button type="button" role="menuitem" className="delete-action" onClick={() => deleteTask(task)}>Delete</button>
                      </div>}
                    </div>
                  </div>
                </li>
              ))}
              {visibleTasks.length === 0 && <li className="empty-state">Nothing here yet. Add a task above to get started.</li>}
            </ul>}
            {planView === 'Schedule' && activeTab !== 'Collections' && <section className="schedule" aria-label="Daily schedule">
              <div className="timeline" style={{ height: timelineHeight }}>
                <div className="time-axis" aria-hidden="true">
                  {Array.from({ length: (timelineEnd - timelineStart) / 60 + 1 }, (_, index) => {
                    const minute = timelineStart + index * 60
                    return <div className="time-tick" key={minute} style={{ top: 30 + index * 60 * pixelsPerMinute }}>{formatTime(minute)}</div>
                  })}
                </div>
                <div className="schedule-columns">
                  {[false, true].filter((completed) => activeTab === 'Current plan' || !completed).map((completed) => <div className={`schedule-column ${completed ? 'completed-column' : ''}`} key={String(completed)}>
                    <h3>{activeTab === 'Templates' ? 'Tasks' : completed ? 'Completed' : 'To do'}</h3>
                    <div className={`schedule-lane ${completed ? 'completed-lane' : ''}`}>
                  {tasks.filter((task) => task.done === completed).map((task) => {
                    const slot = scheduledTasks.get(task.id)!
                    const height = Math.max(task.remainingTime * pixelsPerMinute - 3, 28)
                    return <article className={`schedule-task ${task.done ? 'is-done' : ''} ${draggedTaskId === task.id ? 'is-dragging' : ''} ${openScheduleMenuTaskId === task.id ? 'has-open-menu' : ''}`} key={task.id} draggable={!task.done} style={task.done ? undefined : { top: (slot.start - timelineStart) * pixelsPerMinute, height }}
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
                        const droppedOnTask = Boolean(validDrop.current && dragStartOrder.current)
                        if (!validDrop.current && dragStartOrder.current) setTasks(dragStartOrder.current)
                        if (droppedOnTask) refreshSchedule()
                        dragStartOrder.current = null
                        validDrop.current = false
                        setDraggedTaskId(null)
                      }}>
                      {activeTab === 'Current plan' && <button className="check-button schedule-check-button" type="button" aria-label={task.done ? `Mark ${task.title} as not complete` : `Mark ${task.title} as done`} aria-pressed={task.done} onClick={() => toggleTask(task.id)}>{task.done && <span>✓</span>}</button>}
                      <div className="schedule-task-info"><strong>{task.title}</strong></div>{!task.done && <span className="schedule-task-time">{formatTime(slot.start)}–{formatTime(slot.end)} · {activeTab === 'Templates' ? `${task.plannedTime} min` : `${task.remainingTime}/${task.plannedTime} min`}</span>}<div className="task-actions schedule-task-actions" aria-label={`Actions for ${task.title}`}>
                        <button className="task-icon-button" type="button" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => startEditing(task)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" /></svg></button>
                        <button className="task-icon-button delete-action" type="button" aria-label={`Delete ${task.title}`} title="Delete" onClick={() => deleteTask(task)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
                        <div className="row-menu-wrap"><button className="row-menu" type="button" aria-label={`More options for ${task.title}`} aria-expanded={openScheduleMenuTaskId === task.id} onClick={() => setOpenScheduleMenuTaskId(openScheduleMenuTaskId === task.id ? null : task.id)}>···</button>
                          {openScheduleMenuTaskId === task.id && <div className="task-menu" role="menu"><button type="button" role="menuitem" onClick={() => startEditing(task)}>Edit</button><button type="button" role="menuitem" className="delete-action" onClick={() => deleteTask(task)}>Delete</button></div>}
                        </div>
                      </div>
                    </article>
                  })}
                    </div>
                  </div>)}
                </div>
              </div>
            </section>}
          </section>
          <div className="plan-actions">
            {activeTab === 'Current plan' && <div className="plan-action-buttons">
              <button className="save-button" type="button" onClick={savePlan} disabled={isSaving || isLoading}>{isSaving ? 'Saving…' : 'Save plan'}</button>
              <button className="save-button" type="button" onClick={loadPlan} disabled={isSaving || isLoading}>{isLoading ? 'Loading…' : 'Load plan'}</button>
              <button className="save-button" type="button" onClick={() => openTemplateNameDialog('current-plan')} disabled={isSaving || isLoading}>Save as template</button>
              <button className="save-button" type="button" onClick={() => void openTemplatePicker()} disabled={isSaving || isLoading}>Initialize from template</button>
            </div>}
          </div>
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
            <label htmlFor="edit-task-planned-time">Planned time (minutes)</label>
            <input id="edit-task-planned-time" type="number" min="1" max="1440" value={editPlannedTime} onChange={(event) => {
              setEditPlannedTime(event.target.value)
            }} onBlur={() => {
              const plannedTime = Number(editPlannedTime)
              const remainingTime = Number(editRemainingTime)
              if (Number.isFinite(plannedTime) && Number.isFinite(remainingTime) && remainingTime > plannedTime) {
                setEditRemainingTime(String(plannedTime))
              }
            }} required />
            {!editingTaskIsTemplate && !editingTaskIsCollection && <><label htmlFor="edit-task-remaining-time">Remaining time (minutes)</label>
            <input id="edit-task-remaining-time" type="number" min="0" max="1440" value={editRemainingTime} onChange={(event) => setEditRemainingTime(event.target.value)} required /></>}
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setEditingTaskId(null)}>Cancel</button><button type="submit" className="add-button">Save changes</button></div>
          </form>
        </section>
      </div>}
      {templateNameDialog !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setTemplateNameDialog(null) }}>
        <section className="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="template-name-heading">
          <h2 id="template-name-heading">{templateNameDialog === 'rename-template' ? 'Rename template' : templateNameDialog === 'current-plan' ? 'Save plan as a template' : templateNameDialog === 'copy-template' ? 'Save template as' : 'Name your template'}</h2>
          <form onSubmit={submitTemplateName}>
            <label htmlFor="template-name">Template name</label>
            <input id="template-name" value={templateNameInput} onChange={(event) => setTemplateNameInput(event.target.value)} maxLength={100} required autoFocus />
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setTemplateNameDialog(null)}>Cancel</button><button type="submit" className="add-button" disabled={isSaving}>{isSaving ? 'Saving…' : templateNameDialog === 'rename-template' ? 'Rename template' : 'Save template'}</button></div>
          </form>
        </section>
      </div>}
      {templatePickerOpen && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setTemplatePickerOpen(false) }}>
        <section className="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="template-picker-heading">
          <h2 id="template-picker-heading">Initialize plan from a template</h2>
          <form onSubmit={initializePlanFromTemplate}>
            <label htmlFor="template-picker">Choose a template</label>
            <select id="template-picker" value={templatePickerSelection} onChange={(event) => setTemplatePickerSelection(event.target.value)} required>
              {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setTemplatePickerOpen(false)}>Cancel</button><button type="submit" className="add-button" disabled={isLoading}>{isLoading ? 'Loading…' : 'Initialize plan'}</button></div>
          </form>
        </section>
      </div>}
      {collectionNameDialog !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCollectionNameDialog(null) }}>
        <section className="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="collection-name-heading">
          <h2 id="collection-name-heading">{collectionNameDialog === 'rename' ? 'Rename collection' : collectionNameDialog === 'copy' ? 'Save collection as' : 'Name your collection'}</h2>
          <form onSubmit={submitCollectionName}>
            <label htmlFor="collection-name">Collection name</label>
            <input id="collection-name" value={collectionNameInput} onChange={(event) => setCollectionNameInput(event.target.value)} maxLength={100} required autoFocus />
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setCollectionNameDialog(null)}>Cancel</button><button type="submit" className="add-button" disabled={isSaving}>{isSaving ? 'Saving…' : collectionNameDialog === 'rename' ? 'Rename collection' : 'Save collection'}</button></div>
          </form>
        </section>
      </div>}
      {movingTask && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSaving) setMovingTask(null) }}>
        <section className="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="move-task-heading">
          <h2 id="move-task-heading">Move task to a collection</h2>
          <form onSubmit={submitMoveTask}>
            <label htmlFor="move-collection-select">Choose a collection for “{movingTask.task.title}”</label>
            <select id="move-collection-select" value={moveCollectionSelection} onChange={(event) => setMoveCollectionSelection(event.target.value)} required>
              {collections.filter((collection) => movingTask.source !== 'collection' || collection.id !== selectedCollectionId).map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
            </select>
            <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setMovingTask(null)} disabled={isSaving}>Cancel</button><button type="submit" className="add-button" disabled={isSaving}>{isSaving ? 'Moving…' : 'Move task'}</button></div>
          </form>
        </section>
      </div>}
      {deletingTaskId !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeletingTaskId(null) }}>
        <section className="edit-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-task-heading" aria-describedby="delete-task-description">
          <div className="delete-icon" aria-hidden="true">!</div>
          <h2 id="delete-task-heading">Delete this task?</h2>
          <p id="delete-task-description">“{(deletingTaskIsTemplate ? templateTasks : deletingTaskIsCollection ? collectionTasks : planTasks).find((task) => task.id === deletingTaskId)?.title}” will be permanently removed from your list.</p>
          <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setDeletingTaskId(null)}>Cancel</button><button type="button" className="delete-confirm-button" onClick={confirmDeleteTask}>Delete task</button></div>
        </section>
      </div>}
      {deletingTemplateId !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeletingTemplateId(null) }}>
        <section className="edit-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-template-heading">
          <div className="delete-icon" aria-hidden="true">!</div>
          <h2 id="delete-template-heading">Delete this template?</h2>
          <p>“{deletingTemplateName}” will be permanently removed.</p>
          <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setDeletingTemplateId(null)}>Cancel</button><button type="button" className="delete-confirm-button" onClick={() => void confirmDeleteTemplate()} disabled={isSaving}>{isSaving ? 'Deleting…' : 'Delete template'}</button></div>
        </section>
      </div>}
      {deletingCollectionId !== null && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeletingCollectionId(null) }}>
        <section className="edit-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-collection-heading">
          <div className="delete-icon" aria-hidden="true">!</div>
          <h2 id="delete-collection-heading">Delete this collection?</h2>
          <p>“{deletingCollectionName}” and its tasks will be permanently removed.</p>
          <div className="dialog-actions"><button type="button" className="cancel-button" onClick={() => setDeletingCollectionId(null)}>Cancel</button><button type="button" className="delete-confirm-button" onClick={() => void confirmDeleteCollection()} disabled={isSaving}>{isSaving ? 'Deleting…' : 'Delete collection'}</button></div>
        </section>
      </div>}
      {saveStatus && <div className={`save-notification ${saveStatus.startsWith('Could not') ? 'is-error' : ''}`} role={saveStatus.startsWith('Could not') ? 'alert' : 'status'} aria-live={saveStatus.startsWith('Could not') ? 'assertive' : 'polite'}>{saveStatus}</div>}
    </main>
  )
}

export default App
