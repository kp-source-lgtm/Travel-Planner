import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { ActivityId } from '../../../core/domain/primitives';
import { formatDistance, formatDuration } from '../../../core/domain/route';
import { TRAVEL_MODES, TravelMode } from '../../../core/domain/trip';
import { TripMapStore } from '../../../core/state/trip-map-store';

interface SvgPoint {
  readonly x: number;
  readonly y: number;
}

interface SvgProjection {
  readonly stops: readonly {
    readonly id: ActivityId;
    readonly stopNumber: number;
    readonly title: string;
    readonly x: number;
    readonly y: number;
  }[];
  readonly legs: readonly {
    readonly key: string;
    readonly points: string;
    readonly dashed: boolean;
  }[];
  readonly picked: SvgPoint | null;
  readonly toCoordinates: (svgX: number, svgY: number) => { latitude: number; longitude: number };
}

const SVG_W = 640;
const SVG_H = 480;
const SVG_PAD = 48;

@Component({
  selector: 'app-trip-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-map.html',
  styleUrl: './trip-map.css',
})
export class TripMap {
  readonly mapStore = inject(TripMapStore);
  readonly modes = TRAVEL_MODES;
  private readonly mapHost = viewChild<ElementRef<HTMLElement>>('mapCanvas');

  readonly summaryText = computed(() => {
    const route = this.mapStore.dayRoute();
    if (!route || route.stops.length === 0) {
      return 'Add a location to an activity to see pins and routes.';
    }
    const stopLabel = `${route.stops.length} ${route.stops.length === 1 ? 'stop' : 'stops'}`;
    if (route.legs.length === 0) {
      return route.unlocatedCount > 0
        ? `${stopLabel} · ${route.unlocatedCount} without location`
        : `${stopLabel} mapped`;
    }
    const estimated = route.legs.some((leg) => leg.estimated) ? ' (est.)' : '';
    const unmapped = route.unlocatedCount > 0 ? ` · ${route.unlocatedCount} unmapped` : '';
    return `${stopLabel} · ${formatDistance(route.totalDistanceMeters)} · ${formatDuration(route.totalDurationSeconds)}${estimated}${unmapped}`;
  });

  readonly svgProjection = computed<SvgProjection>(() => {
    const route = this.mapStore.dayRoute();
    const stops = route?.stops ?? [];
    const picked = this.mapStore.pickedCoordinates() ?? this.mapStore.focusCoordinates();
    const fallbackCenter = this.mapStore.defaultCenter();
    const allCoords = [
      ...stops.map((s) => s.place.coordinates),
      ...(route?.legs.flatMap((leg) => leg.path) ?? []),
      ...(picked ? [picked] : []),
    ];

    const centerLat = allCoords[0]?.latitude ?? fallbackCenter?.latitude ?? 35.6812;
    const centerLng = allCoords[0]?.longitude ?? fallbackCenter?.longitude ?? 139.7671;
    let minLat = centerLat - 0.02;
    let maxLat = centerLat + 0.02;
    let minLng = centerLng - 0.02;
    let maxLng = centerLng + 0.02;

    if (allCoords.length >= 2) {
      minLat = Math.min(...allCoords.map((c) => c.latitude));
      maxLat = Math.max(...allCoords.map((c) => c.latitude));
      minLng = Math.min(...allCoords.map((c) => c.longitude));
      maxLng = Math.max(...allCoords.map((c) => c.longitude));
      if (maxLat - minLat < 0.004) {
        minLat -= 0.002;
        maxLat += 0.002;
      }
      if (maxLng - minLng < 0.004) {
        minLng -= 0.002;
        maxLng += 0.002;
      }
    }

    const innerW = SVG_W - SVG_PAD * 2;
    const innerH = SVG_H - SVG_PAD * 2;
    const project = (lat: number, lng: number): SvgPoint => ({
      x: SVG_PAD + ((lng - minLng) / (maxLng - minLng)) * innerW,
      y: SVG_H - SVG_PAD - ((lat - minLat) / (maxLat - minLat)) * innerH,
    });

    return {
      stops: stops.map((stop) => {
        const pt = project(stop.place.coordinates.latitude, stop.place.coordinates.longitude);
        return { id: stop.id, stopNumber: stop.stopNumber, title: stop.title, x: pt.x, y: pt.y };
      }),
      legs: (route?.legs ?? []).map((leg) => ({
        key: `${leg.fromActivityId}->${leg.toActivityId}`,
        points: leg.path
          .map((c) => {
            const p = project(c.latitude, c.longitude);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' '),
        dashed: leg.mode === 'walking' || leg.estimated,
      })),
      picked: picked ? project(picked.latitude, picked.longitude) : null,
      toCoordinates: (svgX: number, svgY: number) => ({
        latitude: Number(
          (minLat + ((SVG_H - SVG_PAD - svgY) / innerH) * (maxLat - minLat)).toFixed(6),
        ),
        longitude: Number((minLng + ((svgX - SVG_PAD) / innerW) * (maxLng - minLng)).toFixed(6)),
      }),
    };
  });

  constructor() {
    afterNextRender(() => {
      const element = this.mapHost()?.nativeElement;
      if (element) void this.mapStore.attachCanvas(element);
    });
  }

  changeDefaultMode(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as TravelMode;
    this.mapStore.setDefaultMode(value);
  }

  handleSvgClick(event: MouseEvent): void {
    if (!this.mapStore.pickMode()) return;
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((event.clientY - rect.top) / rect.height) * SVG_H;
    this.mapStore.pickCoordinates(this.svgProjection().toCoordinates(svgX, svgY));
  }
}
