export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(OFFLINE, 0);
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data !== null) return data as T;
  const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
  throw new ApiError(res.status < 500 && message ? message : BROKEN, res.status);
}

const OFFLINE = 'No connection. Check the internet and try again.';
const BROKEN = 'The server did not respond. Check that the backend and database are running, then try again.';
