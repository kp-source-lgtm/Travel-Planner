import { Injectable, inject } from '@angular/core';
import { CITY_DIRECTORY } from '../../domain/location-directory';
import { immutable } from '../../domain/primitives';
import { Coordinates, Place } from '../../domain/trip';
import { parsePlace } from '../../domain/trip-validation';
import { PlaceGateway, PlaceSuggestion } from '../map-gateways';
import { GoogleMapsLoader } from './google-maps-loader';
import { GooglePlacePrediction } from './google-maps-types';

@Injectable({ providedIn: 'root' })
export class GooglePlaceGateway extends PlaceGateway {
  private readonly loader = inject(GoogleMapsLoader);
  private sessionToken: object | null = null;
  private readonly pendingPredictions = new Map<string, GooglePlacePrediction>();

  override async search(query: string, bias?: Coordinates): Promise<readonly PlaceSuggestion[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return immutable([]);

    try {
      const { lib } = await this.loader.importLibrary('places');
      if (lib.AutocompleteSuggestion) {
        if (!this.sessionToken && lib.AutocompleteSessionToken) {
          this.sessionToken = new lib.AutocompleteSessionToken();
        }
        const request: Record<string, unknown> = { input: trimmed };
        if (this.sessionToken) request['sessionToken'] = this.sessionToken;
        if (bias) {
          request['locationBias'] = {
            center: { lat: bias.latitude, lng: bias.longitude },
            radius: 50_000,
          };
        }
        const response = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        const suggestions: PlaceSuggestion[] = [];
        for (const entry of response.suggestions.slice(0, 5)) {
          const prediction = entry.placePrediction;
          if (!prediction) continue;
          const name =
            prediction.mainText?.text?.trim() || prediction.text?.text?.trim() || trimmed;
          const address = prediction.secondaryText?.text?.trim();
          const placeId = prediction.placeId?.trim();
          if (placeId) this.pendingPredictions.set(placeId, prediction);
          suggestions.push(
            immutable({
              name: name.slice(0, 200),
              ...(address ? { address: address.slice(0, 1000) } : {}),
              ...(placeId ? { placeId: placeId.slice(0, 300) } : {}),
            }),
          );
        }
        return immutable(suggestions);
      }
    } catch {
      // Fall through to Maps JS SDK Geocoder when Places (New) is not enabled on the key.
    }

    const geocoded = await this.searchWithGeocoder(trimmed, bias);
    if (geocoded.length > 0) return geocoded;
    return this.searchOfflineDirectory(trimmed);
  }

  override async resolve(suggestion: PlaceSuggestion): Promise<Place> {
    if (suggestion.coordinates) {
      this.sessionToken = null;
      return parsePlace(suggestion);
    }
    if (suggestion.placeId) {
      try {
        const cachedPrediction = this.pendingPredictions.get(suggestion.placeId);
        this.pendingPredictions.delete(suggestion.placeId);
        this.sessionToken = null;

        if (cachedPrediction?.toPlace) {
          const { place } = await cachedPrediction
            .toPlace()
            .fetchFields({ fields: ['id', 'displayName', 'formattedAddress', 'location'] });
          const loc = place.location;
          return parsePlace({
            name: place.displayName || suggestion.name,
            ...((place.formattedAddress ?? suggestion.address)
              ? { address: place.formattedAddress ?? suggestion.address }
              : {}),
            placeId: place.id ?? suggestion.placeId,
            ...(loc ? { coordinates: { latitude: loc.lat(), longitude: loc.lng() } } : {}),
          });
        }

        const { lib } = await this.loader.importLibrary('places');
        if (lib.Place) {
          const instance = new lib.Place({ id: suggestion.placeId });
          const { place } = await instance.fetchFields({
            fields: ['id', 'displayName', 'formattedAddress', 'location'],
          });
          const loc = place.location;
          return parsePlace({
            name: place.displayName || suggestion.name,
            ...((place.formattedAddress ?? suggestion.address)
              ? { address: place.formattedAddress ?? suggestion.address }
              : {}),
            placeId: place.id ?? suggestion.placeId,
            ...(loc ? { coordinates: { latitude: loc.lat(), longitude: loc.lng() } } : {}),
          });
        }
      } catch {
        // Fall back to geocoding by placeId or query below.
      }

      const geocoded = await this.geocodePlaceIdOrText(suggestion);
      if (geocoded) return geocoded;
    }
    return parsePlace(suggestion);
  }

  private async searchWithGeocoder(
    query: string,
    bias?: Coordinates,
  ): Promise<readonly PlaceSuggestion[]> {
    try {
      const { lib } = await this.loader.importLibrary('geocoding');
      const geocoder = new lib.Geocoder();
      const request: Record<string, unknown> = { address: query };
      if (bias) {
        request['bounds'] = {
          north: bias.latitude + 0.25,
          south: bias.latitude - 0.25,
          east: bias.longitude + 0.25,
          west: bias.longitude - 0.25,
        };
      }
      const { results } = await geocoder.geocode(request);
      return immutable(
        results.slice(0, 5).flatMap((item) => {
          const loc = item.geometry?.location;
          if (!loc) return [];
          const name =
            item.address_components?.[0]?.long_name?.trim() ||
            item.formatted_address?.split(',')[0]?.trim() ||
            query;
          const address = item.formatted_address?.trim();
          const placeId = item.place_id?.trim();
          return [
            immutable({
              name: name.slice(0, 200),
              ...(address ? { address: address.slice(0, 1000) } : {}),
              ...(placeId ? { placeId: placeId.slice(0, 300) } : {}),
              coordinates: { latitude: loc.lat(), longitude: loc.lng() },
            }),
          ];
        }),
      );
    } catch {
      return immutable([]);
    }
  }

  private async geocodePlaceIdOrText(suggestion: PlaceSuggestion): Promise<Place | null> {
    try {
      const { lib } = await this.loader.importLibrary('geocoding');
      const geocoder = new lib.Geocoder();
      const request = suggestion.placeId
        ? { placeId: suggestion.placeId }
        : { address: suggestion.address ?? suggestion.name };
      const { results } = await geocoder.geocode(request);
      const first = results[0];
      const loc = first?.geometry?.location;
      if (!loc) return null;
      return parsePlace({
        name: suggestion.name,
        ...((first?.formatted_address ?? suggestion.address)
          ? { address: first?.formatted_address ?? suggestion.address }
          : {}),
        ...(suggestion.placeId ? { placeId: suggestion.placeId } : {}),
        coordinates: { latitude: loc.lat(), longitude: loc.lng() },
      });
    } catch {
      return null;
    }
  }

  private searchOfflineDirectory(query: string): readonly PlaceSuggestion[] {
    const needle = query.trim().toLowerCase();
    return immutable(
      CITY_DIRECTORY.filter(
        (entry) =>
          entry.city.toLowerCase().includes(needle) ||
          entry.country.toLowerCase().includes(needle) ||
          (entry.aliases?.some((alias) => alias.includes(needle)) ?? false),
      )
        .slice(0, 5)
        .map((entry) =>
          immutable({
            name: entry.city,
            address: `${entry.city}, ${entry.country}`,
            coordinates: entry.coordinates,
          }),
        ),
    );
  }
}
