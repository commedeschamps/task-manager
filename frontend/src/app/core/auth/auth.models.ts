export interface AuthUser {
  id: number;
  username: string;
  role: 'USER' | 'ADMIN';
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export type RegisterPayload = LoginPayload;
