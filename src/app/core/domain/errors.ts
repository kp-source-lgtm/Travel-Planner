export type ErrorCode =
  | 'validation'
  | 'not-found'
  | 'conflict'
  | 'storage'
  | 'unsupported-version'
  | 'busy'
  | 'unauthenticated';

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface Failure {
  readonly code: ErrorCode;
  readonly message: string;
}

export type Result<T = void> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Failure };

export function failure(error: unknown): Failure {
  return error instanceof AppError
    ? { code: error.code, message: error.message }
    : { code: 'storage', message: 'The operation could not be completed. Please try again.' };
}

export function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AppError('validation', message);
}
