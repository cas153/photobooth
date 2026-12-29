/** Low-level JSON fetch helpers shared by the booth and admin API modules. */

export async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body.message ?? body.error ?? message;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  return parseJson<T>(await fetch(url, init));
}
