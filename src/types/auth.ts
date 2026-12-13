export type FinOpsRole = 'IT Finance Manager' | 'System Administrator';

export interface AuthUser {
  id: string;
  identifier: string;
  displayName: string;
  role: FinOpsRole;
  createdAt: string;
}

export interface AuthSession {
  user: AuthUser;
  token: string | null;
  isGuest: boolean;
}
