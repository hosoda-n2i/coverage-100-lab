import type { IncomingMessage, ServerResponse } from 'node:http'

export interface ApiHandlerOptions {
  tasks?: object[]
  members?: object[]
  now?: () => Date
}

export type ApiHandler = (req: IncomingMessage, res: ServerResponse, next?: () => void) => void

export function createSeedData(today?: Date): { tasks: object[]; members: object[] }

export function createApiHandler(options?: ApiHandlerOptions): ApiHandler
