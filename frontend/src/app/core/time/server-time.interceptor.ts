import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { TimeService } from './time.service';

/** Every API response that carries serverTime refreshes the clock offset. */
export const serverTimeInterceptor: HttpInterceptorFn = (request, next) => {
  const timeService = inject(TimeService);
  return next(request).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) {
        const serverTime = readServerTime(event.body);
        if (serverTime) {
          timeService.updateFromServerTime(serverTime);
        }
      }
    }),
  );
};

function readServerTime(body: unknown): string | undefined {
  if (typeof body === 'object' && body !== null && 'serverTime' in body) {
    const value = (body as { serverTime: unknown }).serverTime;
    return typeof value === 'string' ? value : undefined;
  }
  return undefined;
}
