import { vi } from 'vitest'
import { createApiHandler, type ApiHandler } from '../../server/index.js'
import type { Member, Task } from '../../src/types'

export interface RecordedRequest {
  method: string
  path: string
  body: unknown
}

/** 割り込みの応答。'pass' ならサーバーに渡す。'network' なら通信の失敗にする */
export type Reply = Response | 'pass' | 'network'
type Interceptor = {
  method: string
  path: string
  reply: (req: RecordedRequest) => Reply | Promise<Reply>
}

export interface Held {
  /** 止めていた要求をサーバーに渡す */
  release: () => void
  /** 止めていた要求に、決めた応答を返す */
  respond: (reply: Reply) => void
  /** 要求が届いたら解決する */
  arrived: Promise<void>
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function errorResponse(status: number): Response {
  return json(status, { message: 'error' })
}

function callHandler(handler: ApiHandler, method: string, path: string, body: string | undefined): Promise<Response> {
  return new Promise((resolve) => {
    // ハンドラーは本文をバイト列の非同期の反復として読む
    const chunks = body === undefined ? [] : [new TextEncoder().encode(body)]
    const req = {
      method,
      url: path,
      async *[Symbol.asyncIterator]() {
        yield* chunks
      },
    } as unknown as Parameters<ApiHandler>[0]
    let status = 200
    const res = {
      set statusCode(value: number) {
        status = value
      },
      setHeader() {},
      end(data?: string) {
        resolve(new Response(status === 204 ? null : (data ?? null), { status }))
      },
    } as unknown as Parameters<ApiHandler>[1]
    handler(req, res)
  })
}

/** server/ の API ハンドラーを fetch として使う偽のサーバー */
export function setupServer(options: { tasks: Task[]; members: Member[]; now?: () => Date }) {
  const handler = createApiHandler({
    tasks: options.tasks,
    members: options.members,
    now: options.now ?? (() => new Date()),
  })
  const requests: RecordedRequest[] = []
  const interceptors: Interceptor[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = String(input)
    const rawBody = init?.body === undefined || init.body === null ? undefined : String(init.body)
    const req: RecordedRequest = { method, path, body: rawBody === undefined ? undefined : JSON.parse(rawBody) }
    requests.push(req)
    const index = interceptors.findIndex((i) => i.method === method && i.path === path)
    if (index !== -1) {
      const [interceptor] = interceptors.splice(index, 1)
      const reply = await interceptor.reply(req)
      if (reply === 'network') throw new TypeError('Failed to fetch')
      if (reply !== 'pass') return reply
    }
    return callHandler(handler, method, path, rawBody)
  })
  vi.stubGlobal('fetch', fetchMock)

  const server = {
    requests,
    /** method と path に合う要求を数える */
    count(method: string, path?: string) {
      return requests.filter((r) => r.method === method && (path === undefined || r.path === path)).length
    },
    /** 次の 1 回の要求に割り込む */
    on(method: string, path: string, reply: Interceptor['reply']) {
      interceptors.push({ method, path, reply })
    },
    /** 次の 1 回の要求に、決めた応答を返す */
    reply(method: string, path: string, reply: Reply | (() => Reply)) {
      server.on(method, path, () => (typeof reply === 'function' ? reply() : reply))
    },
    /** 次の 1 回の要求を止めておく */
    hold(method: string, path: string): Held {
      let finish!: (reply: Reply) => void
      let markArrived!: () => void
      const arrived = new Promise<void>((resolve) => {
        markArrived = resolve
      })
      const replied = new Promise<Reply>((resolve) => {
        finish = resolve
      })
      server.on(method, path, () => {
        markArrived()
        return replied
      })
      return { release: () => finish('pass'), respond: (reply) => finish(reply), arrived }
    },
  }
  return server
}

export type FakeServer = ReturnType<typeof setupServer>
