const params = new URLSearchParams(window.location.search)
const rawOrigin = params.get('api_origin')
export const apiOrigin = rawOrigin ? decodeURIComponent(rawOrigin) : null
export const telegramId = params.get('telegram_id')
export const isInAigram = Boolean(apiOrigin && telegramId)

/** Read shell-owned identity state at action time; guest-shell may update it after sign-in. */
export function isInAigramNow(): boolean {
  return Boolean((window as any).Aigram?.isInAigram);
}

/** Read the current shell-owned player id, falling back to the launch query. */
export function getTelegramId(): string | null {
  const current = (window as any).Aigram?.telegramId;
  return current == null || current === '' ? telegramId : String(current);
}

interface BridgeResult<T> {
  request_id: string
  success: boolean
  data?: T
  error?: string
}

export interface AigramResponse<T> {
  retcode: number
  msg: string
  data: T
}

const encode = (value: string) => btoa(unescape(encodeURIComponent(value)))
const decode = (value: string) => decodeURIComponent(escape(atob(value)))

export function callAigramAPI<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID()
    const callbackName = `__aigram_cb_${requestId.replace(/-/g, '_')}`
    const payload = encode(JSON.stringify({
      url,
      method: 'GET',
      data: null,
      request_id: requestId,
      emitter: window.location.origin,
    }))

    let timer = 0
    const cleanup = () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      try { delete (window as unknown as Record<string, unknown>)[callbackName] } catch { /* noop */ }
    }
    const settle = (result: BridgeResult<T>) => {
      if (result.request_id !== requestId) return
      cleanup()
      result.success ? resolve(result.data as T) : reject(new Error(result.error || 'API error'))
    }
    const onMessage = (event: MessageEvent) => {
      if (apiOrigin && event.origin !== apiOrigin) return
      const message = typeof event.data === 'string' ? event.data : ''
      if (!message.startsWith('callAPIResult-')) return
      try { settle(JSON.parse(decode(message.slice(14))) as BridgeResult<T>) } catch { /* timeout fallback */ }
    }

    window.addEventListener('message', onMessage)
    ;(window as unknown as Record<string, unknown>)[callbackName] = (json: string) => {
      try { settle(JSON.parse(json) as BridgeResult<T>) } catch { /* timeout fallback */ }
    }
    timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('timeout'))
    }, 1800)

    const nativeWindow = window as unknown as {
      webkit?: { messageHandlers?: { aigram?: { postMessage: (value: string) => void } } }
    }
    if (nativeWindow.webkit?.messageHandlers?.aigram) {
      nativeWindow.webkit.messageHandlers.aigram.postMessage(`callAPI-${payload}`)
    } else {
      window.parent.postMessage(`callAPI-${payload}`, apiOrigin || '*')
    }
  })
}
