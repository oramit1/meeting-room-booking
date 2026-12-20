import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../shared/toast/toast.service';
import { AuthService } from './auth.service';

/** Adds the JWT to API calls. Any 401 (expired, invalid or missing token) ends the session. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const toastService = inject(ToastService);
  const token = authService.token();

  const isApiRequest = request.url.startsWith(environment.apiUrl);
  const authorizedRequest =
    token && isApiRequest ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

  return next(authorizedRequest).pipe(
    catchError((error: unknown) => {
      if (isApiRequest && error instanceof HttpErrorResponse && error.status === 401) {
        // Only an ended session is "expired"; a wrong email on the login page is not.
        const hadSession = authService.isLoggedIn();
        authService.clear();
        if (hadSession) {
          toastService.info('Your session expired, please log in again');
        }
        void router.navigate(['/login']);
      }
      return throwError(() => error);
    }),
  );
};
