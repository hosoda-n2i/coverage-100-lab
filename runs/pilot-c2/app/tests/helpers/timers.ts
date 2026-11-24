import { vi } from 'vitest'

/**
 * setTimeout だけを偽の時計にする（今日の日付は本物のまま）。
 * Testing Library が偽の時計に気付いて、待つ間に時計を進めるよう、`jest` を置く。
 * そのため findBy などで待つと、偽の時計が数十ミリ秒ずつ進むことがある。
 */
export function useFakeTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) })
}
