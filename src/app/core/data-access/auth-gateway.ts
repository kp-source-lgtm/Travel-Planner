import { Credentials, User } from '../domain/account';

/** Port for the account API. Implementations reject with AppError; me() resolves null when signed out. */
export abstract class AuthGateway {
  abstract me(): Promise<User | null>;
  abstract register(credentials: Credentials): Promise<User>;
  abstract login(credentials: Credentials): Promise<User>;
  abstract logout(): Promise<void>;
}
