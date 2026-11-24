// In-memory API server for the task board.
// The handler can be mounted on Vite's dev server or on a plain node:http server.

const STATUSES = ['todo', 'doing', 'done']

// Allowed status transitions: from -> [to]
const TRANSITIONS = {
  todo: ['doing'],
  doing: ['done', 'todo'],
  done: ['doing'],
}

const TITLE_MAX = 50
const DESCRIPTION_MAX = 500

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function toLocalDateString(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() + days)
  return d
}

/**
 * Development seed data. Due dates are computed from `today` (local date).
 */
export function createSeedData(today = new Date()) {
  const due = (days) => toLocalDateString(addDays(today, days))
  const created = (daysAgo, hour) => {
    const d = addDays(today, -daysAgo)
    d.setHours(hour, 0, 0, 0)
    return d.toISOString()
  }
  return {
    members: [
      { id: 'm1', name: '山田 太郎', email: 'yamada@example.com' },
      { id: 'm2', name: null, email: 'no-name@example.com' },
      { id: 'm3', name: '佐藤 花子', email: 'sato@example.com' },
    ],
    tasks: [
      {
        id: '1',
        title: '議事録をまとめる',
        description: '先週の定例の議事録',
        status: 'todo',
        dueDate: due(-3),
        assigneeId: 'm1',
        createdAt: created(10, 9),
      },
      {
        id: '2',
        title: '請求書を送る',
        description: '',
        status: 'doing',
        dueDate: due(0),
        assigneeId: 'm2',
        createdAt: created(9, 10),
      },
      {
        id: '3',
        title: 'デザインの確認',
        description: '新しい画面のデザインを確認する',
        status: 'todo',
        dueDate: due(5),
        assigneeId: 'm9',
        createdAt: created(8, 11),
      },
      {
        id: '4',
        title: '備品を注文する',
        description: '',
        status: 'done',
        dueDate: null,
        assigneeId: null,
        createdAt: created(7, 12),
      },
      {
        id: '5',
        title: 'Release notes を書く',
        description: '',
        status: 'doing',
        dueDate: due(5),
        assigneeId: 'm3',
        createdAt: created(6, 13),
      },
      {
        id: '6',
        title: '古い資料を片付ける',
        description: '',
        status: 'done',
        dueDate: due(-1),
        assigneeId: 'm1',
        createdAt: created(5, 14),
      },
      {
        id: '7',
        title: '来月の予定を立てる',
        description: '',
        status: 'todo',
        dueDate: null,
        assigneeId: null,
        createdAt: created(4, 15),
      },
    ],
  }
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function validateTitle(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'title must be a string')
  const trimmed = value.trim()
  if (trimmed.length < 1 || trimmed.length > TITLE_MAX) {
    throw new HttpError(400, `title must be 1-${TITLE_MAX} characters`)
  }
  return trimmed
}

function validateDescription(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'description must be a string')
  if (value.length > DESCRIPTION_MAX) {
    throw new HttpError(400, `description must be at most ${DESCRIPTION_MAX} characters`)
  }
  return value
}

function validateDueDate(value) {
  if (value === null) return null
  if (!isValidDateString(value)) throw new HttpError(400, 'dueDate must be YYYY-MM-DD or null')
  return value
}

function validateAssigneeId(value) {
  if (value === null) return null
  if (typeof value !== 'string' || value === '') {
    throw new HttpError(400, 'assigneeId must be a non-empty string or null')
  }
  return value
}

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function sendEmpty(res, status) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  res.end()
}

async function readJsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') throw new HttpError(400, 'request body must be a JSON object')
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'request body is not valid JSON')
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'request body must be a JSON object')
  }
  return body
}

/**
 * Creates a request handler for `/api`.
 *
 * @param {object} [options]
 * @param {Array} [options.tasks] initial tasks (default: development seed data)
 * @param {Array} [options.members] initial members (default: development seed data)
 * @param {() => Date} [options.now] clock used for `createdAt` and the seed data
 * @returns {(req, res, next?) => void} handler. Requests outside `/api` are passed to `next`.
 */
export function createApiHandler(options = {}) {
  const now = options.now ?? (() => new Date())
  const seed = options.tasks && options.members ? null : createSeedData(now())
  let tasks = structuredClone(options.tasks ?? seed.tasks)
  const members = structuredClone(options.members ?? seed.members)
  // Deleted tasks by id, kept so that they can be restored.
  const deleted = new Map()
  let nextId = tasks.reduce((max, t) => (/^\d+$/.test(t.id) ? Math.max(max, Number(t.id)) : max), 0) + 1

  function findTask(id) {
    const task = tasks.find((t) => t.id === id)
    if (!task) throw new HttpError(404, 'task not found')
    return task
  }

  function createTask(body) {
    const task = {
      id: String(nextId++),
      title: validateTitle(body.title),
      description: validateDescription(body.description ?? ''),
      status: 'todo',
      dueDate: validateDueDate(body.dueDate ?? null),
      assigneeId: validateAssigneeId(body.assigneeId ?? null),
      createdAt: now().toISOString(),
    }
    tasks.push(task)
    return task
  }

  function updateTask(id, body) {
    const task = findTask(id)
    const changes = {}
    if ('title' in body) changes.title = validateTitle(body.title)
    if ('description' in body) changes.description = validateDescription(body.description)
    if ('dueDate' in body) changes.dueDate = validateDueDate(body.dueDate)
    if ('assigneeId' in body) changes.assigneeId = validateAssigneeId(body.assigneeId)
    if ('status' in body) {
      if (!STATUSES.includes(body.status)) throw new HttpError(400, 'status must be todo, doing or done')
      // Only the four transitions are allowed. Changing to the current status is also rejected.
      if (!TRANSITIONS[task.status].includes(body.status)) {
        throw new HttpError(409, `cannot change status from ${task.status} to ${body.status}`)
      }
      changes.status = body.status
    }
    Object.assign(task, changes)
    return task
  }

  function deleteTask(id) {
    deleted.set(id, findTask(id))
    tasks = tasks.filter((t) => t.id !== id)
  }

  // Puts a deleted task back as it was. GET keeps returning tasks oldest first.
  function restoreTask(id) {
    const task = deleted.get(id)
    if (!task) throw new HttpError(404, 'deleted task not found')
    deleted.delete(id)
    const at = tasks.findIndex((t) => Date.parse(t.createdAt) > Date.parse(task.createdAt))
    if (at === -1) tasks.push(task)
    else tasks.splice(at, 0, task)
    return task
  }

  async function route(req, res, pathname) {
    const method = req.method ?? 'GET'
    if (pathname === '/api/tasks') {
      if (method === 'GET') return sendJson(res, 200, tasks)
      if (method === 'POST') return sendJson(res, 201, createTask(await readJsonBody(req)))
      throw new HttpError(405, 'method not allowed')
    }
    if (pathname === '/api/members') {
      if (method === 'GET') return sendJson(res, 200, members)
      throw new HttpError(405, 'method not allowed')
    }
    const match = /^\/api\/tasks\/([^/]+)$/.exec(pathname)
    if (match) {
      const id = decodeURIComponent(match[1])
      if (method === 'PATCH') {
        findTask(id)
        return sendJson(res, 200, updateTask(id, await readJsonBody(req)))
      }
      if (method === 'DELETE') {
        deleteTask(id)
        return sendEmpty(res, 204)
      }
      throw new HttpError(405, 'method not allowed')
    }
    const restore = /^\/api\/tasks\/([^/]+)\/restore$/.exec(pathname)
    if (restore) {
      if (method === 'POST') return sendJson(res, 200, restoreTask(decodeURIComponent(restore[1])))
      throw new HttpError(405, 'method not allowed')
    }
    throw new HttpError(404, 'not found')
  }

  return function handleApi(req, res, next) {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    if (pathname !== '/api' && !pathname.startsWith('/api/')) {
      if (next) return next()
      return sendJson(res, 404, { message: 'not found' })
    }
    route(req, res, pathname).catch((error) => {
      if (error instanceof HttpError) return sendJson(res, error.status, { message: error.message })
      sendJson(res, 500, { message: 'internal server error' })
    })
  }
}
