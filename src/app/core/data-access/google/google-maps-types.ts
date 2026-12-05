/**
 * Strict, minimal TypeScript contracts for the Google Maps JavaScript SDK libraries.
 * Confined strictly to core/data-access/google/ so zero vendor types leak outward.
 */
export interface GoogleLatLngLiteral {
  lat: number;
  lng: number;
}

export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}

export interface GoogleMapMouseEvent {
  latLng?: GoogleLatLng | null;
}

export interface GoogleMapsEventListener {
  remove(): void;
}

export interface GoogleLatLngBoundsLiteral {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface GoogleMapInstance {
  setCenter(center: GoogleLatLngLiteral): void;
  setZoom(zoom: number): void;
  fitBounds(bounds: GoogleLatLngBoundsLiteral, padding?: number): void;
  setOptions(options: Record<string, unknown>): void;
  addListener(
    eventName: string,
    handler: (event: GoogleMapMouseEvent) => void,
  ): GoogleMapsEventListener;
}

export interface GooglePolylineInstance {
  setMap(map: GoogleMapInstance | null): void;
}

export interface GoogleMapsLibrary {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance;
  Polyline: new (options: Record<string, unknown>) => GooglePolylineInstance;
}

export interface GoogleAdvancedMarkerInstance {
  map: GoogleMapInstance | null;
  position?: GoogleLatLngLiteral | null;
  zIndex?: number | null;
  addListener(eventName: string, handler: () => void): GoogleMapsEventListener;
}

export interface GoogleClassicMarkerInstance {
  setMap(map: GoogleMapInstance | null): void;
  addListener(eventName: string, handler: () => void): GoogleMapsEventListener;
}

export interface GoogleMarkerLibrary {
  AdvancedMarkerElement?: new (options: {
    map?: GoogleMapInstance | null;
    position: GoogleLatLngLiteral;
    content?: HTMLElement;
    title?: string;
    zIndex?: number;
  }) => GoogleAdvancedMarkerInstance;
  Marker?: new (options: Record<string, unknown>) => GoogleClassicMarkerInstance;
}

export interface GoogleDirectionsLeg {
  distance?: { value: number };
  duration?: { value: number };
  steps?: readonly { path?: readonly GoogleLatLng[] }[];
}

export interface GoogleDirectionsResult {
  routes: readonly {
    legs: readonly GoogleDirectionsLeg[];
    overview_path?: readonly GoogleLatLng[];
  }[];
}

export interface GoogleDirectionsService {
  route(request: {
    origin: GoogleLatLngLiteral | { placeId: string };
    destination: GoogleLatLngLiteral | { placeId: string };
    travelMode: 'WALKING' | 'TRANSIT' | 'DRIVING' | 'BICYCLING';
  }): Promise<GoogleDirectionsResult>;
}

export type GooglePointLike = { lat: number; lng: number } | { lat(): number; lng(): number };

export interface GoogleComputedRoute {
  distanceMeters?: number;
  durationMillis?: number;
  path?: readonly GooglePointLike[];
}

export interface GoogleRouteClass {
  computeRoutes(request: {
    origin: GoogleLatLngLiteral | string;
    destination: GoogleLatLngLiteral | string;
    travelMode: 'WALKING' | 'TRANSIT' | 'DRIVING' | 'BICYCLING';
    fields: readonly string[];
  }): Promise<{ routes?: readonly GoogleComputedRoute[] }>;
}

export interface GoogleRoutesLibrary {
  Route?: GoogleRouteClass;
  DirectionsService?: new () => GoogleDirectionsService;
}

export interface GooglePlacePrediction {
  placeId?: string;
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  text?: { text?: string };
  toPlace?: () => {
    fetchFields(options: { fields: readonly string[] }): Promise<{
      place: {
        id?: string;
        displayName?: string;
        formattedAddress?: string;
        location?: GoogleLatLng | null;
      };
    }>;
  };
}

export interface GooglePlacesLibrary {
  AutocompleteSessionToken?: new () => object;
  AutocompleteSuggestion?: {
    fetchAutocompleteSuggestions(request: Record<string, unknown>): Promise<{
      suggestions: readonly { placePrediction?: GooglePlacePrediction }[];
    }>;
  };
  Place?: new (options: { id: string }) => {
    fetchFields(options: { fields: readonly string[] }): Promise<{
      place: {
        id?: string;
        displayName?: string;
        formattedAddress?: string;
        location?: GoogleLatLng | null;
      };
    }>;
  };
}

export interface GoogleGeocodingLibrary {
  Geocoder: new () => {
    geocode(request: Record<string, unknown>): Promise<{
      results: readonly {
        place_id?: string;
        formatted_address?: string;
        address_components?: readonly { long_name?: string }[];
        geometry?: { location?: GoogleLatLng };
      }[];
    }>;
  };
}
