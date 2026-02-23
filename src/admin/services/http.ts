type ErrorMessage = string | ((res: Response) => string);

type RequestOptions = RequestInit & {
  errorMessage?: ErrorMessage;
  includeBodyInError?: boolean;
  suppressAuthReset?: boolean;
};

export function emitAuthReset(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('lox:auth-reset'));
}

async function handleError(
  res: Response,
  errorMessage?: ErrorMessage,
  includeBodyInError = true,
  suppressAuthReset = false,
): Promise<never> {
  if (res.status === 401 && !suppressAuthReset) {
    emitAuthReset();
  }
  const text = includeBodyInError ? await res.text().catch(() => '') : '';
  const fallback =
    typeof errorMessage === 'function'
      ? errorMessage(res)
      : errorMessage ?? `Request failed (${res.status})`;
  throw new Error(text || fallback);
}

export async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { errorMessage, includeBodyInError, suppressAuthReset, ...init } = options;
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
  });
  if (!res.ok) {
    await handleError(res, errorMessage, includeBodyInError, suppressAuthReset);
  }
  return (await res.json()) as T;
}

export async function requestOk(url: string, options: RequestOptions = {}): Promise<void> {
  const { errorMessage, includeBodyInError, suppressAuthReset, ...init } = options;
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
  });
  if (!res.ok) {
    await handleError(res, errorMessage, includeBodyInError, suppressAuthReset);
  }
}
