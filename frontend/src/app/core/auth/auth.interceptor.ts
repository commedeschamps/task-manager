import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse } from './auth.models';
import { AuthService } from './auth.service';

let refreshInFlight$: Observable<AuthResponse> | null = null;

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.accessToken();
  const authRequest = request.url.startsWith(environment.authBaseUrl);
  const refreshableAuthRequest = request.url.endsWith('/me');
  const withToken = token && (!authRequest || refreshableAuthRequest)
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(withToken).pipe(catchError((error: HttpErrorResponse) => {
    const canRefresh = error.status === 401 && (!authRequest || refreshableAuthRequest);
    if (!canRefresh) return throwError(() => error);

    refreshInFlight$ ??= auth.refresh().pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
      finalize(() => refreshInFlight$ = null)
    );

    return refreshInFlight$.pipe(
      switchMap((response) => next(request.clone({
        setHeaders: { Authorization: `Bearer ${response.accessToken}` }
      }))),
      catchError((refreshError) => {
        auth.expireSession();
        void router.navigateByUrl('/auth');
        return throwError(() => refreshError);
      })
    );
  }));
};
