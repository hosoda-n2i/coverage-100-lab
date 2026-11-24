import { vi } from 'vitest'
import { createApiHandler } from '../../server/index.js'
import type { Member, Task } from '../../src/types'
import { defaultMembers, defaultTasks } from './fixtures'

type Handler = ReturnType<typeof createApiHandler>

export interface RecordedRequest {
  method: string
  path: string
  body: unknown
}

/** 差し替えた応答。`passthrough` を呼ぶと本物のサーバーの応答を返す */
export type Responder = (passthrough: () => Promise<Response>) => Response | Promise<Response>

/** server/index.js のハンドラーを、fetch の形で呼べるようにする */
function dispatch(handler: Handler, method: string, url: string, bodyText: string | undefined): Promise<Response> {
  return new Promise((resolve) => {
    const chunks = bodyText === undefined ? [] : [new TextEncoder().encode(bodyText)]
    const req = {
      method,
      url,
      async *[Symbol.asyncIterator]() {
        yield* chunks
      },
    }
    const headers = new Headers()
    const res = {
      statusCode: 200,
      setHeader(name: string, value: string) {
        headers.set(name, value)
      },
      end(body?: string) {
        const status = this.statusCode
        resolve(new Response(status === 204 ? null : (body ?? null), { status, headers }))
      },
    }
    handler(req as unknown as Parameters<Handler>[0], res as unknown as Parameters<Handler>[1])
  })
}

export interface FakeServer {
  /** 画面が呼んだ API の記録 */
  requests: RecordedRequest[]
  /** GET 以外の記録 */
  mutations: () => RecordedRequest[]
  /** 次に来る `method path` の 1 回だけ応答を差し替える */
  once: (method: string, path: string, respond: Responder) => void
  fetch: ReturnType<typeof vi.fn>
}

/**
 * 本物の API サーバー（server/index.js）をメモリーの中で動かし、global の fetch をそれにつなぐ。
 */
export function startServer(options: { tasks?: Task[]; members?: Member[] } = {}): FakeServer {
  const handler = createApiHandler({
    tasks: options.tasks ?? defaultTasks(),
    members: options.members ?? defaultMembers(),
  })
  const requests: RecordedRequest[] = []
  const overrides: { method: string; path: string; respond: Responder }[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = String(input)
    const bodyText = typeof init?.body === 'string' ? init.body : undefined
    requests.push({ method, path, body: bodyText === undefined ? undefined : JSON.parse(bodyText) })
    const passthrough = () => dispatch(handler, method, path, bodyText)
    const index = overrides.findIndex((o) => o.method === method && o.path === path)
    if (index >= 0) {
      const [override] = overrides.splice(index, 1)
      return override.respond(passthrough)
    }
    return passthrough()
  })
  vi.stubGlobal('fetch', fetchMock)

  return {
    requests,
    mutations: () => requests.filter((r) => r.method !== 'GET'),
    once: (method, path, respond) => {
      overrides.push({ method, path, respond })
    },
    fetch: fetchMock,
  }
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function errorResponse(status: number): Response {
  return jsonResponse(status, { message: 'error' })
}

export function networkError(): Promise<Response> {
  return Promise.reject(new TypeError('Failed to fetch'))
}

export interface Deferred {
  promise: Promise<void>
  resolve: () => void
}

export function deferred(): Deferred {
  let resolve!: () => void
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** 応答を `gate` が開くまで止める。開いたら `respond` の応答を返す */
export function gated(gate: Deferred, respond: Responder = (passthrough) => passthrough()): Responder {
  return async (passthrough) => {
    await gate.promise
    return respond(passthrough)
  }
}
