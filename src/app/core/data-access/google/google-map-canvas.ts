import { Injectable, NgZone, inject } from '@angular/core';
import {
  MapCanvasCallbacks,
  MapCanvasGateway,
  MapCanvasState,
  MapMountResult,
} from '../map-gateways';
import { GoogleMapsLoader } from './google-maps-loader';
import {
  GoogleLatLngLiteral,
  GoogleMapInstance,
  GoogleMapsEventListener,
  GoogleMapsLibrary,
  GoogleMarkerLibrary,
  GooglePolylineInstance,
} from './google-maps-types';

const FALLBACK_WORLD_CENTER: GoogleLatLngLiteral = { lat: 20, lng: 0 };

interface CleanupItem {
  destroy(): void;
}

@Injectable({ providedIn: 'root' })
export class GoogleMapCanvasAdapter extends MapCanvasGateway {
  private readonly loader = inject(GoogleMapsLoader);
  private readonly zone = inject(NgZone);

  override async mount(
    container: HTMLElement,
    initial: MapCanvasState,
    callbacks: MapCanvasCallbacks,
  ): Promise<MapMountResult> {
    try {
      const [{ lib: mapsLib, config }, { lib: markerLib }] = await Promise.all([
        this.loader.importLibrary('maps'),
        this.loader.importLibrary('marker'),
      ]);

      return this.zone.runOutsideAngular(() => {
        const startCenter = initial.defaultCenter
          ? { lat: initial.defaultCenter.latitude, lng: initial.defaultCenter.longitude }
          : FALLBACK_WORLD_CENTER;
        const map = new mapsLib.Map(container, {
          center: startCenter,
          zoom: initial.defaultCenter ? 12 : 2,
          ...(config.mapId ? { mapId: config.mapId } : {}),
          clickableIcons: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });

        let currentState = initial;
        let lastSignature = '';
        let lastFocusSignature = '';
        let markerItems: CleanupItem[] = [];
        let polylines: GooglePolylineInstance[] = [];
        const mapClickListener: GoogleMapsEventListener = map.addListener('click', (event) => {
          if (!currentState.pickMode || !event.latLng) return;
          const coordinates = {
            latitude: Number(event.latLng.lat().toFixed(6)),
            longitude: Number(event.latLng.lng().toFixed(6)),
          };
          this.zone.run(() => callbacks.onPickCoordinates(coordinates));
        });

        const clearOverlays = () => {
          for (const item of markerItems) item.destroy();
          markerItems = [];
          for (const line of polylines) line.setMap(null);
          polylines = [];
        };

        const render = (state: MapCanvasState) => {
          currentState = state;
          map.setOptions({ draggableCursor: state.pickMode ? 'crosshair' : null });
          clearOverlays();

          polylines = this.renderPolylines(mapsLib, map, state);
          markerItems = this.renderMarkers(markerLib, map, state, (id) => {
            this.zone.run(() => callbacks.onSelectActivity(id));
          });

          const focusKey = state.focusCoordinates
            ? `${state.focusCoordinates.latitude.toFixed(5)},${state.focusCoordinates.longitude.toFixed(5)}`
            : '';
          if (focusKey && focusKey !== lastFocusSignature) {
            lastFocusSignature = focusKey;
            map.setCenter({
              lat: state.focusCoordinates!.latitude,
              lng: state.focusCoordinates!.longitude,
            });
            map.setZoom(15);
            return;
          }
          if (!focusKey) lastFocusSignature = '';

          const defaultKey = state.defaultCenter
            ? `${state.defaultCenter.latitude.toFixed(4)},${state.defaultCenter.longitude.toFixed(4)}`
            : 'none';
          const stopsKey = state.stops
            .map(
              (s) =>
                `${s.id}:${s.place.coordinates.latitude.toFixed(5)},${s.place.coordinates.longitude.toFixed(5)}`,
            )
            .join('|');
          const signature = `${defaultKey}::${stopsKey}`;
          if (signature !== lastSignature) {
            lastSignature = signature;
            this.fitViewport(map, state);
          }
        };

        render(initial);

        const unsubscribeAuth = this.loader.onAuthFailure(() => {
          this.zone.run(() =>
            callbacks.onRuntimeFailure?.('Google Maps rejected the configured API key.'),
          );
        });

        return {
          mode: 'interactive' as const,
          handle: {
            update: render,
            destroy: () => {
              unsubscribeAuth();
              mapClickListener.remove();
              clearOverlays();
            },
          },
        };
      });
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Google Maps JavaScript SDK could not be loaded.';
      return { mode: 'fallback', reason };
    }
  }

  private renderPolylines(
    mapsLib: GoogleMapsLibrary,
    map: GoogleMapInstance,
    state: MapCanvasState,
  ): GooglePolylineInstance[] {
    return state.legs.map((leg) => {
      const path = leg.path.map((point) => ({ lat: point.latitude, lng: point.longitude }));
      const dashed = leg.mode === 'walking' || leg.estimated;
      return new mapsLib.Polyline({
        map,
        path,
        geodesic: true,
        strokeColor: leg.mode === 'transit' ? '#1f5f8b' : '#194e36',
        strokeOpacity: dashed ? 0 : 0.88,
        strokeWeight: dashed ? 3 : 4,
        ...(dashed
          ? {
              icons: [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeOpacity: 0.9,
                    strokeColor: '#194e36',
                    scale: 3,
                  },
                  offset: '0',
                  repeat: '12px',
                },
              ],
            }
          : {}),
      });
    });
  }

  private renderMarkers(
    markerLib: GoogleMarkerLibrary,
    map: GoogleMapInstance,
    state: MapCanvasState,
    onSelect: (id: MapCanvasState['stops'][number]['id']) => void,
  ): CleanupItem[] {
    const items: CleanupItem[] = [];

    for (const stop of state.stops) {
      const position = {
        lat: stop.place.coordinates.latitude,
        lng: stop.place.coordinates.longitude,
      };
      const isActive = state.activeActivityId === stop.id;

      if (markerLib.AdvancedMarkerElement) {
        const badge = document.createElement('div');
        badge.textContent = String(stop.stopNumber);
        badge.style.cssText = [
          'display:flex',
          'align-items:center',
          'justify-content:center',
          `width:${isActive ? '34px' : '28px'}`,
          `height:${isActive ? '34px' : '28px'}`,
          'border-radius:999px',
          `background:${isActive ? '#a85b24' : '#194e36'}`,
          'color:#ffffff',
          'font-family:system-ui,sans-serif',
          'font-size:13px',
          'font-weight:700',
          'border:2px solid #ffffff',
          'box-shadow:0 1px 4px rgba(0,0,0,0.28)',
          'cursor:pointer',
        ].join(';');
        const marker = new markerLib.AdvancedMarkerElement({
          map,
          position,
          content: badge,
          title: `${stop.stopNumber}. ${stop.title}`,
          zIndex: isActive ? 100 : stop.stopNumber,
        });
        const click = marker.addListener('click', () => onSelect(stop.id));
        items.push({
          destroy: () => {
            click.remove();
            marker.map = null;
          },
        });
      } else if (markerLib.Marker) {
        const marker = new markerLib.Marker({
          map,
          position,
          title: `${stop.stopNumber}. ${stop.title}`,
          label: { text: String(stop.stopNumber), color: '#ffffff', fontWeight: '700' },
          zIndex: isActive ? 100 : stop.stopNumber,
        });
        const click = marker.addListener('click', () => onSelect(stop.id));
        items.push({
          destroy: () => {
            click.remove();
            marker.setMap(null);
          },
        });
      }
    }

    const previewCoord = state.pickedCoordinates ?? state.focusCoordinates;
    if (previewCoord) {
      const pickedPosition = {
        lat: previewCoord.latitude,
        lng: previewCoord.longitude,
      };
      if (markerLib.AdvancedMarkerElement) {
        const pin = document.createElement('div');
        pin.textContent = '+';
        pin.style.cssText = [
          'display:flex',
          'align-items:center',
          'justify-content:center',
          'width:28px',
          'height:28px',
          'border-radius:999px',
          'background:#a85b24',
          'color:#ffffff',
          'font-weight:700',
          'border:2px solid #ffffff',
        ].join(';');
        const marker = new markerLib.AdvancedMarkerElement({
          map,
          position: pickedPosition,
          content: pin,
          title: 'Selected location',
          zIndex: 200,
        });
        items.push({
          destroy: () => {
            marker.map = null;
          },
        });
      } else if (markerLib.Marker) {
        const marker = new markerLib.Marker({
          map,
          position: pickedPosition,
          title: 'Selected location',
          zIndex: 200,
        });
        items.push({ destroy: () => marker.setMap(null) });
      }
    }

    return items;
  }

  private fitViewport(map: GoogleMapInstance, state: MapCanvasState): void {
    if (state.stops.length === 0) {
      if (state.defaultCenter) {
        map.setCenter({
          lat: state.defaultCenter.latitude,
          lng: state.defaultCenter.longitude,
        });
        map.setZoom(12);
      }
      return;
    }
    if (state.stops.length === 1) {
      const only = state.stops[0]!.place.coordinates;
      map.setCenter({ lat: only.latitude, lng: only.longitude });
      map.setZoom(15);
      return;
    }
    const points = [
      ...state.stops.map((stop) => stop.place.coordinates),
      ...state.legs.flatMap((leg) => leg.path),
    ];
    let north = -90;
    let south = 90;
    let east = -180;
    let west = 180;
    for (const point of points) {
      if (point.latitude > north) north = point.latitude;
      if (point.latitude < south) south = point.latitude;
      if (point.longitude > east) east = point.longitude;
      if (point.longitude < west) west = point.longitude;
    }
    if (north >= south && east >= west) {
      map.fitBounds({ north, south, east, west }, 52);
    }
  }
}
