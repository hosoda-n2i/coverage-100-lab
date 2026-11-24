import { vi } from 'vitest'
import { createApiHandler } from '../server/index.js'
import type { Member, Task } from '../src/types'

/** 画面が送ったリクエスト */
export interface ApiRequest {
  method: string
  path: string
  body: unknown
}

/** 応答を作る。`passThrough` を呼ぶと、本物の API サーバーの応答を返す */
export type Responder = (request: ApiRequest, passThrough: () => Promise<Response>) => Response | Promise<Response>

export function jsonResponse(status: number, body: unknown = { message: 'error' }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** 通信の失敗（`fetch` が reject する） */
export const networkError: Responder = () => {
  throw new TypeError('Failed to fetch')
}

/** 止めておいた応答を返す操作 */
export interface HeldResponse {
  /** 本物の API サーバーの応答を返す */
  pass: () => void
  respond: (status: number, body?: unknown) => void
  fail: () => void
}

/**
 * `fetch` を差し替えて、`server/` の API ハンドラーに渡す。
 * 応答は 1 回ごとに差し替えたり、止めておいたりできる。
 */
export function setupApi(initial: { tasks: Task[]; members: Member[] }) {
  const handler = createApiHandler({ tasks: initial.tasks, members: initial.members })
  const requests: ApiRequest[] = []
  const overrides: { method: string; path: string; responder: Responder }[] = []

  function callServer(method: string, path: string, bodyText: string | undefined): Promise<Response> {
    const req = {
      method,
      url: path,
      headers: {},
      async *[Symbol.asyncIterator]() {
        if (bodyText !== undefined) yield new TextEncoder().encode(bodyText)
      },
    }
    return new Promise((resolve) => {
      const headers: Record<string, string> = {}
      const res = {
        statusCode: 200,
        setHeader(name: string, value: string) {
          headers[name] = value
        },
        end(data?: string) {
          const body = res.statusCode === 204 ? null : (data ?? null)
          resolve(new Response(body, { status: res.statusCode, headers }))
        },
      }
      handler(req as never, res as never)
    })
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    const bodyText = typeof init?.body === 'string' ? init.body : undefined
    const request: ApiRequest = { method, path, body: bodyText === undefined ? undefined : JSON.parse(bodyText) }
    requests.push(request)
    const passThrough = () => callServer(method, path, bodyText)
    const index = overrides.findIndex((o) => o.method === method && o.path === path)
    if (index === -1) return passThrough()
    const [override] = overrides.splice(index, 1)
    return override.responder(request, passThrough)
  })
  vi.stubGlobal('fetch', fetchMock)

  /** 次の 1 回の `method path` の応答を差し替える */
  function once(method: string, path: string, responder: Responder) {
    overrides.push({ method, path, responder })
  }

  /** 次の 1 回の `method path` の応答を、テストが返すまで止めておく */
  function hold(method: string, path: string): HeldResponse {
    let release: (responder: Responder) => void = () => {}
    const gate = new Promise<Responder>((resolve) => {
      release = resolve
    })
    once(method, path, async (request, passThrough) => (await gate)(request, passThrough))
    return {
      pass: () => release((_, passThrough) => passThrough()),
      respond: (status, body) => release(() => jsonResponse(status, body)),
      fail: () => release(networkError),
    }
  }

  /** `method`（と `path`）に合うリクエスト */
  function requestsOf(method: string, path?: string): ApiRequest[] {
    return requests.filter((r) => r.method === method && (path === undefined || r.path === path))
  }

  /** 本物の API サーバーに直接送る。テストの中で、ほかの利用者の変更を作るのに使う */
  async function serverRequest(method: string, path: string, body?: unknown): Promise<Response> {
    return callServer(method, path, body === undefined ? undefined : JSON.stringify(body))
  }

  return { fetchMock, requests, requestsOf, once, hold, serverRequest }
}

export type MockApi = ReturnType<typeof setupApi>
