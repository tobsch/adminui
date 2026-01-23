type ErrorMessage = string | ((res: Response) => string);

type RequestOptions = RequestInit & {
  errorMessage?: ErrorMessage;
  includeBodyInError?: boolean;
};

async function handleError(
  res: Response,
  errorMessage?: ErrorMessage,
  includeBodyInError = true,
): Promise<never> {
  const text = includeBodyInError ? await res.text().catch(() => '') : '';
  const fallback =
    typeof errorMessage === 'function'
      ? errorMessage(res)
      : errorMessage ?? `Request failed (${res.status})`;
  throw new Error(text || fallback);
}

export async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { errorMessage, includeBodyInError, ...init } = options;
  const res = await fetch(url, init);
  if (!res.ok) {
    await handleError(res, errorMessage, includeBodyInError);
  }
  return (await res.json()) as T;
}

export async function requestOk(url: string, options: RequestOptions = {}): Promise<void> {
  const { errorMessage, includeBodyInError, ...init } = options;
  const res = await fetch(url, init);
  if (!res.ok) {
    await handleError(res, errorMessage, includeBodyInError);
  }
}
