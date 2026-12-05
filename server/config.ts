import { AuthLimits, DEFAULT_LIMITS } from './routes/auth';

const LIMIT_VARIABLES: Readonly<Record<keyof AuthLimits, string>> = {
  loginPerUser: 'AUTH_LOGIN_PER_USER',
  loginPerAddress: 'AUTH_LOGIN_PER_ADDRESS',
  registerPerAddress: 'AUTH_REGISTER_PER_ADDRESS',
};

/**
 * Rate limits from the environment, defaulting to DEFAULT_LIMITS. The end-to-end suite raises
 * the sign-up limit this way. An invalid value stops the server instead of disabling a limit.
 */
export function authLimitsFromEnv(env: NodeJS.ProcessEnv): AuthLimits {
  const limits: Record<keyof AuthLimits, number> = { ...DEFAULT_LIMITS };
  for (const key of Object.keys(LIMIT_VARIABLES) as (keyof AuthLimits)[]) {
    const name = LIMIT_VARIABLES[key];
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(value) || value < 1)
      throw new Error(`${name} must be a positive whole number, got "${raw}".`);
    limits[key] = value;
  }
  return Object.freeze(limits);
}
