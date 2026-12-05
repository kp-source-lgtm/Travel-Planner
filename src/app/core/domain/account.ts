import { requireCondition } from './errors';
import { immutable } from './primitives';
import { record } from './trip-validation';

export interface User {
  readonly id: string;
  readonly username: string;
}
export interface Credentials {
  readonly username: string;
  readonly password: string;
}
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
const USERNAME = /^[A-Za-z0-9_.-]+$/;
const USER_ID = /^[A-Za-z0-9-]{1,100}$/;

/** Returns a user-facing problem with a username, or null when it is acceptable. */
export function usernameProblem(value: string): string | null {
  const name = value.trim();
  if (name.length < USERNAME_MIN || name.length > USERNAME_MAX)
    return `Usernames are ${USERNAME_MIN} to ${USERNAME_MAX} characters.`;
  if (!USERNAME.test(name)) return 'Use only letters, digits, dots, dashes and underscores.';
  return null;
}
/** Returns a user-facing problem with a new password, or null when it is acceptable. */
export function passwordProblem(password: string, username = ''): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (username.trim() && password.toLowerCase() === username.trim().toLowerCase())
    return 'Your password must differ from your username.';
  return null;
}
export function parseUsername(value: unknown): string {
  requireCondition(typeof value === 'string', 'Enter a username.');
  const problem = usernameProblem(value);
  requireCondition(problem === null, problem ?? '');
  return value.trim();
}
export function parsePassword(value: unknown, username: string): string {
  requireCondition(typeof value === 'string', 'Enter a password.');
  const problem = passwordProblem(value, username);
  requireCondition(problem === null, problem ?? '');
  return value;
}
/**
 * Registration enforces the password rules; sign-in only bounds the length, so a rule change
 * never locks out an existing account.
 */
export function parseCredentials(value: unknown, mode: 'register' | 'login'): Credentials {
  const item = record(value);
  const username = parseUsername(item['username']);
  const password = item['password'];
  if (mode === 'register')
    return immutable({ username, password: parsePassword(password, username) });
  requireCondition(
    typeof password === 'string' && password.length > 0 && [...password].length <= PASSWORD_MAX,
    'Enter your password.',
  );
  return immutable({ username, password });
}
/** Untrusted user JSON (API responses) enters the app only through this decoder. */
export function parseUser(value: unknown): User {
  const item = record(value);
  const id = item['id'];
  requireCondition(typeof id === 'string' && USER_ID.test(id), 'Invalid user identifier.');
  return immutable({ id, username: parseUsername(item['username']) });
}
