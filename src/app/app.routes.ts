import { Routes } from '@angular/router';
import { authGuard, signedOutGuard } from './auth-navigation';
import type { TripPage } from './features/trips/trip-page/trip-page';
import type { CreateTripPage } from './features/trips/create-trip-page/create-trip-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'trips' },
  {
    path: 'sign-in',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./features/auth/auth-page').then((module) => module.AuthPage),
  },
  {
    path: 'sign-up',
    canActivate: [signedOutGuard],
    data: { signingUp: true },
    loadComponent: () => import('./features/auth/auth-page').then((module) => module.AuthPage),
  },
  {
    path: 'trips',
    canActivate: [authGuard],
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/trips/trip-list-page/trip-list-page').then(
        (module) => module.TripListPage,
      ),
  },
  {
    path: 'trips/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/trips/create-trip-page/create-trip-page').then(
        (module) => module.CreateTripPage,
      ),
    canDeactivate: [(component: CreateTripPage) => component.canLeave()],
  },
  {
    path: 'trips/:tripId',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/trips/trip-page/trip-page').then((module) => module.TripPage),
    canDeactivate: [(component: TripPage) => component.canLeave()],
  },
  { path: '**', redirectTo: 'trips' },
];
