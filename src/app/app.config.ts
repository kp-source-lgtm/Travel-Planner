import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { tripSessionInterceptor } from './auth-navigation';
import { routes } from './app.routes';
import { AuthGateway } from './core/data-access/auth-gateway';
import { HttpAuthGateway } from './core/data-access/http-auth-gateway';
import { GoogleMapCanvasAdapter } from './core/data-access/google/google-map-canvas';
import { GooglePlaceGateway } from './core/data-access/google/google-place-gateway';
import { GoogleRouteGateway } from './core/data-access/google/google-route-gateway';
import { HttpTripRepository } from './core/data-access/http-trip-repository';
import { LocalTripRepository } from './core/data-access/local-trip-repository';
import { MapCanvasGateway, PlaceGateway, RouteGateway } from './core/data-access/map-gateways';
import { TripRepository } from './core/data-access/trip-repository';
import { LEGACY_TRIP_REPOSITORY } from './core/state/legacy-trip-import';
import { TRIP_SEED } from './core/state/trip-store';
import { createDemoTrip } from './core/data/demo-trip';
import { TripId } from './core/domain/primitives';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([tripSessionInterceptor])),
    { provide: AuthGateway, useClass: HttpAuthGateway },
    { provide: TripRepository, useClass: HttpTripRepository },
    { provide: LEGACY_TRIP_REPOSITORY, useClass: LocalTripRepository },
    { provide: PlaceGateway, useExisting: GooglePlaceGateway },
    { provide: RouteGateway, useExisting: GoogleRouteGateway },
    { provide: MapCanvasGateway, useExisting: GoogleMapCanvasAdapter },
    {
      provide: TRIP_SEED,
      useValue: (id: TripId) => (id === 'tokyo-demo' ? createDemoTrip() : null),
    },
  ],
};
