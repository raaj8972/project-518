export interface JsonResponseLike {
  ok: boolean;
  status?: number;
  text?: () => Promise<string>;
  json?: () => Promise<unknown>;
}

/** Parse a fetch JSON response safely so non-JSON gateway or 500 text never surfaces raw JSON SyntaxError. */
export async function readApiJson<T = Record<string, any>>(
  response: JsonResponseLike,
  fallbackError = 'Unable to complete the request.'
): Promise<T> {
  let data: any = null;
  const unexpectedError = () =>
    response.ok
      ? 'Server returned an unexpected response format.'
      : `${fallbackError} (Server error${response.status ? ` ${response.status}` : ''})`;

  if (typeof response.text === 'function') {
    const raw = await response.text();
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(unexpectedError());
      }
    }
  } else if (typeof response.json === 'function') {
    try {
      data = await response.json();
    } catch {
      throw new Error(unexpectedError());
    }
  }

  if (!response.ok) {
    throw new Error((data && typeof data.error === 'string' && data.error) || fallbackError);
  }
  return (data ?? {}) as T;
}
