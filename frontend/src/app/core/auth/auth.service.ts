import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse, AuthUser, LoginPayload, RegisterPayload } from './auth.models';

const ACCESS_TOKEN_KEY = 'task-manager:access-token';
const USER_KEY = 'task-manager:current-user';
const AUTH_MESSAGE_KEY = 'task-manager:auth-message';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenState = signal<string | null>(sessionStorage.getItem(ACCESS_TOKEN_KEY));
  private readonly userState = signal<AuthUser | null>(this.readStoredUser());

  readonly currentUser = this.userState.asReadonly();
  readonly isAuthenticated = computed(() => !!this.tokenState() && !!this.userState());

  accessToken(): string | null {
    return this.tokenState();
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.authBaseUrl}/login`, payload, { withCredentials: true })
      .pipe(tap((response) => this.applySession(response)));
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.authBaseUrl}/register`, payload, { withCredentials: true })
      .pipe(tap((response) => this.applySession(response)));
  }

  refresh(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.authBaseUrl}/refresh`, {}, { withCredentials: true })
      .pipe(tap((response) => this.applySession(response)));
  }

  me(): Observable<AuthUser> {
    return this.http.get<AuthUser>(`${environment.authBaseUrl}/me`)
      .pipe(tap((user) => this.storeUser(user)));
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${environment.authBaseUrl}/logout`, {}, { withCredentials: true })
      .pipe(tap(() => this.clearSession()));
  }

  clearSession(): void {
    this.tokenState.set(null);
    this.userState.set(null);
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  expireSession(): void {
    this.clearSession();
    sessionStorage.setItem(AUTH_MESSAGE_KEY, 'Сессия истекла. Войдите снова.');
  }

  consumeAuthMessage(): string | null {
    const message = sessionStorage.getItem(AUTH_MESSAGE_KEY);
    sessionStorage.removeItem(AUTH_MESSAGE_KEY);
    return message;
  }

  private applySession(response: AuthResponse): void {
    this.tokenState.set(response.accessToken);
    sessionStorage.setItem(ACCESS_TOKEN_KEY, response.accessToken);
    this.storeUser(response.user);
  }

  private storeUser(user: AuthUser): void {
    this.userState.set(user);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  private readStoredUser(): AuthUser | null {
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      sessionStorage.removeItem(USER_KEY);
      return null;
    }
  }
}
