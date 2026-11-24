import { vi } from 'vitest'
import { createApiHandler } from '../server/index.js'
import type { Member, Task } from '../src/types'

export interface ApiCall {
  method: string
  path: string
  body: unknown
}

/** What an override returns: a response, a network failure, or `'pass'` to let the real server answer. */
export type Reply = { status: number; body?: unknown } | 'network-error' | 'pass'
type Responder = (call: ApiCall) => Reply | Promise<Reply>

interface Override {
  method: string
  path: string | RegExp
  responder: Responder
  once: boolean
}

export interface Gate {
  /** Resolves when the held request has reached the server. */
  reached: Promise<void>
  release: () => void
}

/**
 * A `fetch` replacement backed by the real API handler in `server/`.
 * Tests can override individual requests to simulate failures or to hold a response.
 */
export function createFakeServer(options: { tasks: Task[]; members: Member[]; now?: () => Date }) {
  const handler = createApiHandler({ tasks: options.tasks, members: options.members, now: options.now })
  const calls: ApiCall[] = []
  const overrides: Override[] = []

  function callServer(call: ApiCall): Promise<{ status: number; body: string }> {
    const text = call.body === undefined ? '' : JSON.stringify(call.body)
    return new Promise((resolve) => {
      const req = {
        method: call.method,
        url: call.path,
        headers: {},
        async *[Symbol.asyncIterator]() {
          if (text) yield new TextEncoder().encode(text)
        },
      }
      const res = {
        statusCode: 200,
        setHeader() {},
        end(data?: string) {
          resolve({ status: res.statusCode, body: data ?? '' })
        },
      }
      handler(req as never, res as never)
    })
  }

  async function respond(call: ApiCall): Promise<Response> {
    const index = overrides.findIndex(
      (o) =>
        o.method === call.method && (typeof o.path === 'string' ? o.path === call.path : o.path.test(call.path)),
    )
    let reply: Reply = 'pass'
    if (index !== -1) {
      const override = overrides[index]
      if (override.once) overrides.splice(index, 1)
      reply = await override.responder(call)
    }
    if (reply === 'network-error') throw new TypeError('Failed to fetch')
    if (reply === 'pass') {
      const { status, body } = await callServer(call)
      return new Response(status === 204 ? null : body, { status })
    }
    const body = reply.status === 204 ? null : JSON.stringify(reply.body ?? { message: 'error' })
    return new Response(body, { status: reply.status })
  }

  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin)
    const call: ApiCall = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)
    return respond(call)
  })

  return {
    fetch,
    calls,
    /** Calls other than the GETs for tasks and members. */
    writes: () => calls.filter((c) => c.method !== 'GET'),
    gets: () => calls.filter((c) => c.method === 'GET'),
    on(method: string, path: string | RegExp, responder: Responder, { once = true } = {}) {
      overrides.push({ method, path, responder, once })
    },
    reply(method: string, path: string | RegExp, reply: Reply, { once = true } = {}) {
      overrides.push({ method, path, responder: () => reply, once })
    },
    /** Holds the next matching request until `release()` is called, then lets the server answer it. */
    hold(method: string, path: string | RegExp, after: Reply = 'pass'): Gate {
      let reach!: () => void
      let release!: () => void
      const reached = new Promise<void>((r) => (reach = r))
      const released = new Promise<void>((r) => (release = r))
      overrides.push({
        method,
        path,
        once: true,
        responder: async () => {
          reach()
          await released
          return after
        },
      })
      return { reached, release }
    },
    /** Changes data on the server directly, as another user would. */
    async patch(id: string, body: Partial<Task>) {
      await callServer({ method: 'PATCH', path: `/api/tasks/${id}`, body })
    },
    async remove(id: string) {
      await callServer({ method: 'DELETE', path: `/api/tasks/${id}`, body: undefined })
    },
  }
}

export type FakeServer = ReturnType<typeof createFakeServer>
