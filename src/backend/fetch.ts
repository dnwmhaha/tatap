const TIMEOUT_MS = 20_000;

/**
 * Phones can lose a connection without noticing, and then a request never ends by
 * itself. The limit covers the body too, so the whole reply is read here. taTap only
 * ever receives small text replies.
 */
export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  let abort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    abort = () => {
      controller.abort();
      reject(new Error('The connection timed out.'));
    };
  });
  const timer = setTimeout(abort, TIMEOUT_MS);
  if (init?.signal?.aborted) abort();
  init?.signal?.addEventListener('abort', abort);

  async function run(): Promise<Response> {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const { status, statusText, headers } = response;
    const text = await response.text();
    // A Response may not have a body, even an empty one, with these.
    const body = [204, 205, 304].includes(status) ? null : text;
    return new Response(body, { status, statusText, headers });
  }

  try {
    return await Promise.race([run(), aborted]);
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
};
