import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Never attach credentials to arbitrary URLs, including external or protocol-relative URLs.
  const isApi = request.url.startsWith('/payment-api/api/v1/')
    || request.url.startsWith('/ledger-api/api/v1/');
  if (!isApi || request.url === '/payment-api/api/v1/auth/token') return next(request);
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const authenticated = token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request;
  return next(authenticated).pipe(catchError(error => {
    if (error instanceof HttpErrorResponse && error.status === 401 && token && auth.token() === token) {
      auth.clear();
      void router.navigateByUrl('/login');
    }
    return throwError(() => error);
  }));
};
