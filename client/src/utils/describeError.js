// client/src/utils/describeError.js
// Pure classification of a failed API request into the states the UI renders. No imports, so it is unit-testable in Node.

/**
 * Classify a failed request for the UI.
 * @returns {{ kind: 'network'|'validation'|'conflict'|'forbidden'|'notFound'|'auth'|'server',
 *            message: string, fieldErrors: Record<string,string>, code: string|null, details: object|null }}
 */
export const describeError = (error) => {
  if (!error?.response) {
    return {
      kind: 'network',
      message: 'We could not reach the server. Check your connection and try again.',
      fieldErrors: {},
      code: null,
      details: null,
    };
  }
  const { status, data } = error.response;
  const fieldErrors = data?.errors || {};
  const code = data?.code || null;
  // Safe, structured context the server attaches to some refusals (e.g. { key, limit, used } for a plan limit)
  const details = data?.details && typeof data.details === 'object' ? data.details : null;
  const message = data?.message || 'Something went wrong. Please try again.';
  if (status === 400) return { kind: 'validation', message, fieldErrors, code, details };
  if (status === 401) return { kind: 'auth', message: 'Your session has expired. Please sign in again.', fieldErrors, code, details };
  if (status === 403) return { kind: 'forbidden', message, fieldErrors, code, details };
  if (status === 404) return { kind: 'notFound', message, fieldErrors, code, details };
  if (status === 409) return { kind: 'conflict', message, fieldErrors, code, details };
  if (status === 413) return { kind: 'fileTooLarge', message, fieldErrors, code, details };
  if (status === 503) return { kind: 'unavailable', message, fieldErrors, code, details };
  return { kind: 'server', message: 'Something went wrong on our side. Please try again.', fieldErrors, code, details };
};
