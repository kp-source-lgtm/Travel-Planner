import { AuthGateway } from '../core/data-access/auth-gateway';

const user = { id: 'test-user', username: 'test-user' };

export const signedInAuthProvider = {
  provide: AuthGateway,
  useValue: { me: async () => user },
};
