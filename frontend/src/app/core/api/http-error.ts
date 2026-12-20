import { HttpErrorResponse } from '@angular/common/http';

/** The API's error message, if any. Nest validation errors arrive as an array of messages. */
export function readServerMessage(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }
  const message: unknown = (error.error as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) {
    return message.join('. ');
  }
  return typeof message === 'string' ? message : null;
}
