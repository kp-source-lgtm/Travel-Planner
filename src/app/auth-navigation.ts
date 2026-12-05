import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, PRIMARY_OUTLET, Router, UrlTree } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthSession } from './core/state/auth-session';

export function tripReturnUrl(router: Router, value: string | null): UrlTree {
  const fallback = router.createUrlTree(['/trips']);
  if (!value?.startsWith('/trips') || value.includes('\\')) return fallback;
  const url = router.parseUrl(value);
  const group = url.root.children[PRIMARY_OUTLET];
  const segments = group?.segments ?? [];
  if (
    Object.keys(url.root.children).length !== 1 ||
    (group && Object.keys(group.children).length > 0) ||
    segments[0]?.path !== 'trips' ||
    segments.length > 2 ||
    segments.some((segment) => Object.keys(segment.parameters).length > 0) ||
    (segments.length === 2 && !/^[A-Za-z0-9_-]{1,100}$/.test(segments[1]?.path ?? ''))
  )
    return fallback;
  return url;
}

export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.restore();
  return (
    session.user() !== null ||
    router.createUrlTree(['/sign-in'], { queryParams: { returnUrl: state.url } })
  );
};

export const signedOutGuard: CanActivateFn = async (route) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.restore();
  return session.user() === null || tripReturnUrl(router, route.queryParamMap.get('returnUrl'));
};

/** Trip requests can expire the session. Sign-in failures are handled by the auth gateway. */
export const tripSessionInterceptor: HttpInterceptorFn = (request, next) => {
  if (!/^\/api\/trips(?:\/|\?|$)/.test(request.url)) return next(request);
  const session = inject(AuthSession);
  const router = inject(Router);
  const user = session.user();
  const scopedRequest = user
    ? request.clone({ setHeaders: { 'X-Expected-User': user.id } })
    : request;

  return next(scopedRequest).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        user &&
        session.user() === user
      ) {
        session.expire();
        // Let the caller process the failure before canDeactivate asks about any unsaved changes.
        const returnUrl = router.url;
        queueMicrotask(() => {
          if (session.status() === 'signed-out' && router.url === returnUrl) {
            void router.navigate(['/sign-in'], { queryParams: { returnUrl }, replaceUrl: true });
          }
        });
      }
      return throwError(() => error);
    }),
  );
};
