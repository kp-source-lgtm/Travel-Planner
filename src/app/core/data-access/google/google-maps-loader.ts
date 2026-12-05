import { Injectable, inject } from '@angular/core';
import { AppError } from '../../domain/errors';
import { MAPS_CONFIG_LOADER, MapsRuntimeConfig } from '../map-gateways';
import {
  GoogleGeocodingLibrary,
  GoogleMapsLibrary,
  GoogleMarkerLibrary,
  GooglePlacesLibrary,
  GoogleRoutesLibrary,
} from './google-maps-types';

interface GoogleLibraryMap {
  maps: GoogleMapsLibrary;
  marker: GoogleMarkerLibrary;
  routes: GoogleRoutesLibrary;
  places: GooglePlacesLibrary;
  geocoding: GoogleGeocodingLibrary;
}

type GlobalWithGoogle = typeof globalThis & {
  google?: {
    maps?: {
      importLibrary?: <K extends keyof GoogleLibraryMap>(name: K) => Promise<GoogleLibraryMap[K]>;
    };
  };
  gm_authFailure?: () => void;
};

let sharedScriptPromise: Promise<void> | null = null;

@Injectable({ providedIn: 'root' })
export class GoogleMapsLoader {
  private readonly loadConfig = inject(MAPS_CONFIG_LOADER);
  private bootstrapPromise: Promise<MapsRuntimeConfig> | null = null;
  private authFailed = false;
  private readonly authListeners = new Set<() => void>();

  onAuthFailure(listener: () => void): () => void {
    this.authListeners.add(listener);
    if (this.authFailed) listener();
    return () => this.authListeners.delete(listener);
  }

  async importLibrary<K extends keyof GoogleLibraryMap>(
    library: K,
  ): Promise<{ readonly lib: GoogleLibraryMap[K]; readonly config: MapsRuntimeConfig }> {
    if (this.authFailed) {
      throw new AppError('storage', 'Google Maps API key was rejected.');
    }
    this.bootstrapPromise ??= this.bootstrap();
    const config = await this.bootstrapPromise;
    const host = globalThis as GlobalWithGoogle;
    const importer = host.google?.maps?.importLibrary;
    if (!importer) {
      throw new AppError('storage', 'Google Maps importLibrary is unavailable.');
    }
    const lib = await importer(library);
    if (this.authFailed) {
      throw new AppError('storage', 'Google Maps authentication failed.');
    }
    return { lib, config };
  }

  private async bootstrap(): Promise<MapsRuntimeConfig> {
    const config = await this.loadConfig();
    const host = globalThis as GlobalWithGoogle;
    if (host.google?.maps?.importLibrary) {
      return config;
    }
    if (!config.apiKey) {
      throw new AppError(
        'not-found',
        'No Google Maps API key configured in public/maps-config.local.json.',
      );
    }
    if (typeof document === 'undefined') {
      throw new AppError('storage', 'Browser DOM is unavailable for Google Maps.');
    }
    host.gm_authFailure = () => {
      this.authFailed = true;
      for (const listener of this.authListeners) listener();
    };
    await this.loadScriptTag(config.apiKey);
    return config;
  }

  private loadScriptTag(apiKey: string): Promise<void> {
    sharedScriptPromise ??= new Promise<void>((resolve, reject) => {
      const callbackName = '__travelPlannerGoogleMapsReady';
      (globalThis as Record<string, unknown>)[callbackName] = () => {
        delete (globalThis as Record<string, unknown>)[callbackName];
        resolve();
      };
      const script = document.createElement('script');
      const params = new URLSearchParams({
        key: apiKey,
        v: 'weekly',
        loading: 'async',
        callback: callbackName,
      });
      script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        sharedScriptPromise = null;
        this.bootstrapPromise = null;
        delete (globalThis as Record<string, unknown>)[callbackName];
        reject(new AppError('storage', 'Failed to download Google Maps JavaScript SDK.'));
      };
      document.head.append(script);
    });
    return sharedScriptPromise;
  }
}
