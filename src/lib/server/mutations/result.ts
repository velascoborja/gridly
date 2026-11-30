// Shared outcome of a financial mutation. HTTP routes turn it into a Response and
// MCP tools into a tool result, so both report the same validation errors.

export interface MutationFailure {
  ok: false;
  status: number;
  error: string;
  details?: Record<string, unknown>;
}

export interface MutationSuccess<T> {
  ok: true;
  value: T;
}

export type MutationResult<T> = MutationSuccess<T> | MutationFailure;

export function succeed<T>(value: T): MutationSuccess<T> {
  return { ok: true, value };
}

export function fail(status: number, error: string, details?: Record<string, unknown>): MutationFailure {
  return details ? { ok: false, status, error, details } : { ok: false, status, error };
}

export function failureResponse(failure: MutationFailure): Response {
  return Response.json({ error: failure.error, ...failure.details }, { status: failure.status });
}

/** JSON body of the mutated row on success, or the error body and status on failure. */
export function mutationResponse<T>(result: MutationResult<T>, successStatus = 200): Response {
  if (!result.ok) return failureResponse(result);
  return Response.json(result.value, { status: successStatus });
}
