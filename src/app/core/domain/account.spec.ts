import {
  parseCredentials,
  parsePassword,
  parseUser,
  parseUsername,
  passwordProblem,
  usernameProblem,
} from './account';

describe('account rules', () => {
  it('accepts and trims valid usernames', () => {
    expect(parseUsername('  j.toan_2-x ')).toBe('j.toan_2-x');
    expect(usernameProblem('abc')).toBeNull();
  });
  it('rejects short, long or oddly spelled usernames', () => {
    for (const name of ['ab', 'a'.repeat(33), 'has space', 'émile', 'semi;colon', ''])
      expect(() => parseUsername(name)).toThrow();
    expect(() => parseUsername(42)).toThrow();
  });
  it('enforces password length and difference from the username', () => {
    expect(passwordProblem('long enough!')).toBeNull();
    expect(passwordProblem('short')).toMatch(/at least 10/);
    expect(passwordProblem('x'.repeat(129))).toMatch(/at most 128/);
    expect(passwordProblem('🙂'.repeat(10))).toBeNull();
    expect(passwordProblem('TravelFan99', 'travelfan99')).toMatch(/differ/);
    expect(() => parsePassword(undefined, 'someone')).toThrow();
  });
  it('applies the password rules on registration only', () => {
    expect(parseCredentials({ username: ' amy ', password: 'correct horse' }, 'register')).toEqual({
      username: 'amy',
      password: 'correct horse',
    });
    expect(() => parseCredentials({ username: 'amy', password: 'short' }, 'register')).toThrow();
    expect(parseCredentials({ username: 'amy', password: 'short' }, 'login').password).toBe(
      'short',
    );
    expect(() => parseCredentials({ username: 'amy', password: '' }, 'login')).toThrow();
    expect(() => parseCredentials(null, 'login')).toThrow();
  });
  it('decodes users from untrusted JSON', () => {
    const user = parseUser({ id: '0b6c6f0e-7f5e-4c4a-9b8e-3c8d1b2a4f00', username: 'amy' });
    expect(user.username).toBe('amy');
    expect(Object.isFrozen(user)).toBe(true);
    expect(() => parseUser({ id: '../x', username: 'amy' })).toThrow();
    expect(() => parseUser({ id: 'abc', username: 'a' })).toThrow();
  });
});
