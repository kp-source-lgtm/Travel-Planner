import { describe, expect, it } from 'vitest';
import { authLimitsFromEnv, listenHostFromEnv } from './config';
import { DEFAULT_LIMITS } from './routes/auth';

describe('listenHostFromEnv', () => {
  it('listens on loopback unless told otherwise', () => {
    expect(listenHostFromEnv({})).toBe('127.0.0.1');
    expect(listenHostFromEnv({ API_HOST: '' })).toBe('127.0.0.1');
    expect(listenHostFromEnv({ API_HOST: '   ' })).toBe('127.0.0.1');
  });
  it('uses API_HOST when it is set', () => {
    expect(listenHostFromEnv({ API_HOST: '0.0.0.0' })).toBe('0.0.0.0');
    expect(listenHostFromEnv({ API_HOST: ' ::1 ' })).toBe('::1');
  });
});

describe('authLimitsFromEnv', () => {
  it('keeps the defaults when nothing is set', () => {
    expect(authLimitsFromEnv({})).toEqual(DEFAULT_LIMITS);
    expect(authLimitsFromEnv({ AUTH_LOGIN_PER_USER: '' })).toEqual(DEFAULT_LIMITS);
  });
  it('reads each limit independently', () => {
    expect(
      authLimitsFromEnv({ AUTH_REGISTER_PER_ADDRESS: '10000', AUTH_LOGIN_PER_USER: ' 7 ' }),
    ).toEqual({ ...DEFAULT_LIMITS, registerPerAddress: 10000, loginPerUser: 7 });
  });
  it('refuses values that would silently weaken or disable a limit', () => {
    for (const value of ['0', '-1', '1.5', 'many', '1e3', '9007199254740993'])
      expect(() => authLimitsFromEnv({ AUTH_LOGIN_PER_ADDRESS: value })).toThrow(
        /AUTH_LOGIN_PER_ADDRESS must be a positive whole number/,
      );
  });
});
