import { Routes } from '@angular/router';
import type { TripPage } from './features/trips/trip-page/trip-page';
import type { CreateTripPage } from './features/trips/create-trip-page/create-trip-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'trips' },
  {
    path: 'trips',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/trips/trip-list-page/trip-list-page').then(
        (module) => module.TripListPage,
      ),
  },
  {
    path: 'trips/new',
    loadComponent: () =>
      import('./features/trips/create-trip-page/create-trip-page').then(
        (module) => module.CreateTripPage,
      ),
    canDeactivate: [(component: CreateTripPage) => component.canLeave()],
  },
  {
    path: 'trips/:tripId',
    loadComponent: () =>
      import('./features/trips/trip-page/trip-page').then((module) => module.TripPage),
    canDeactivate: [(component: TripPage) => component.canLeave()],
  },
  { path: '**', redirectTo: 'trips' },
];
