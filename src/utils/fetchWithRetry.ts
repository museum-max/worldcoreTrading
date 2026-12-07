export interface FetchRetryOptions extends RequestInit {
  /** Per-attempt timeout in milliseconds (default: 9000ms). */
  timeoutMs?: number;
}

/**
 * Resilient fetch wrapper for AI Studio iframe, transient dev-server reloads,
 * and external RPC / market endpoints.
 * Retries TypeError network hiccups, timeouts (unless caller aborted),
 * and transient 408 / 429 / 502 / 503 / 504 responses with exponential backoff.
 */
export async function fetchWithRetry(
  url: string,
  options: FetchRetryOptions = {},
  retries = 2
): Promise<Response> {
  const { timeoutMs = 9000, signal: callerSignal, ...fetchOptions } = options;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (callerSignal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    const timeoutController = new AbortController();
    let timedOut = false;
    const onCallerAbort = () => timeoutController.abort();

    if (callerSignal) {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: timeoutController.signal,
      });

      const isTransientStatus =
        response.status === 408 ||
        response.status === 429 ||
        (response.status >= 502 && response.status <= 504);

      if (isTransientStatus && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
        continue;
      }

      return response;
    } catch (err: any) {
      if (callerSignal?.aborted) {
        throw new DOMException('Request aborted', 'AbortError');
      }
      lastErr = timedOut
        ? new Error(`Request to ${url} timed out after ${timeoutMs}ms`)
        : err;

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  }

  throw lastErr;
}
