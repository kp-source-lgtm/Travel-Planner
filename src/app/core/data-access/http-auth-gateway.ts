import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Credentials, User, parseUser } from '../domain/account';
import { AppError, ErrorCode } from '../domain/errors';
import { record } from '../domain/trip-validation';
import { AuthGateway } from './auth-gateway';

const base = '/api/auth';
const errors: Partial<Record<number, readonly [ErrorCode, string]>> = {
  0: ['storage', 'Could not reach the trip server. Check that it is running and try again.'],
  400: ['validation', 'Check your username and password.'],
  401: ['validation', 'The username or password is incorrect.'],
  409: ['conflict', 'That username is already taken.'],
  429: ['busy', 'Too many attempts. Wait before trying again.'],
};

function authError(error: unknown): AppError {
  const fallback = 'The trip server could not complete the request. Please try again.';
  if (!(error instanceof HttpErrorResponse)) return new AppError('storage', fallback);
  const [code, message] = errors[error.status] ?? ['storage', fallback];
  const body: unknown = error.error;
  if (
    error.status < 500 &&
    body &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string' &&
    body.message.trim()
  ) {
    return new AppError(code, body.message);
  }
  return new AppError(code, message);
}

function decodeUser(data: unknown): User {
  try {
    return parseUser(record(data)['user']);
  } catch {
    throw new AppError('storage', 'The trip server returned invalid account data.');
  }
}

@Injectable()
export class HttpAuthGateway extends AuthGateway {
  private readonly http = inject(HttpClient);

  override async me(): Promise<User | null> {
    let data: unknown;
    try {
      data = await firstValueFrom(this.http.get<unknown>(base + '/me'));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) return null;
      throw authError(error);
    }
    return decodeUser(data);
  }

  override register(credentials: Credentials): Promise<User> {
    return this.authenticate('register', credentials);
  }

  override login(credentials: Credentials): Promise<User> {
    return this.authenticate('login', credentials);
  }

  override async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>(base + '/logout', null));
    } catch (error) {
      throw authError(error);
    }
  }

  private async authenticate(
    action: 'register' | 'login',
    credentials: Credentials,
  ): Promise<User> {
    let data: unknown;
    try {
      data = await firstValueFrom(this.http.post<unknown>(base + '/' + action, credentials));
    } catch (error) {
      throw authError(error);
    }
    return decodeUser(data);
  }
}
