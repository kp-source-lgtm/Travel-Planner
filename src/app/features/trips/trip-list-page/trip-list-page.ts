import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TripCatalog } from '../../../core/state/trip-catalog';

@Component({
  selector: 'app-trip-list-page',
  imports: [RouterLink],
  providers: [TripCatalog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <header>
        <div>
          <h1>My trips</h1>
          <p>Your plans, saved in this browser.</p>
        </div>
        <a class="primary" routerLink="/trips/new">Create trip</a>
      </header>
      @let state = catalog.state();
      @if (state.status === 'ready') {
        @if (state.listing.unreadableCount > 0) {
          <p class="warning" role="status">
            {{ state.listing.unreadableCount }} saved trip record(s) could not be opened. They have
            been preserved.
          </p>
        }
        <div class="trips">
          @for (trip of state.listing.trips; track trip.id) {
            <a class="trip" [routerLink]="['/trips', trip.id]">
              <h2>{{ trip.title }}</h2>
              <p>{{ trip.destination }}</p>
              <p class="dates">
                {{ trip.startDate ?? 'No dates yet' }}
                @if (trip.endDate) {
                  – {{ trip.endDate }}
                }
              </p>
              <span class="days"
                >{{ trip.dayCount }} {{ trip.dayCount === 1 ? 'day' : 'days' }}</span
              >
            </a>
          } @empty {
            <section class="empty">
              <h2>Where would you like to go?</h2>
              <p>Create your first trip to start planning activities and tracking your budget.</p>
            </section>
          }
        </div>
      } @else if (state.status === 'error') {
        <section role="alert">
          <p>{{ state.error.message }}</p>
          <button type="button" (click)="catalog.load()">Retry</button>
        </section>
      } @else {
        <p role="status">Loading saved trips…</p>
      }
      <footer>
        Want to explore first? <a routerLink="/trips/tokyo-demo">Open the Tokyo demo</a>.
      </footer>
    </main>
  `,
  styles: `
    main {
      max-width: 1050px;
      margin: auto;
      padding: 40px 24px;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 24px;
      margin-bottom: 32px;
    }
    h1 {
      font-size: clamp(2rem, 4.5vw, 3rem);
      margin: 0 0 6px;
      letter-spacing: -0.03em;
    }
    header p {
      margin: 0;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 1.3rem;
    }
    p {
      color: var(--ink-muted);
      line-height: 1.6;
    }
    a {
      color: var(--brand);
    }
    .primary {
      background: var(--brand);
      color: white;
      padding: 12px 20px;
      border-radius: var(--radius-button);
      text-decoration: none;
      font-weight: 600;
      white-space: nowrap;
    }
    .primary:hover {
      background: var(--brand-hover);
    }
    .trips {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: 20px;
    }
    .trip {
      padding: 24px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-surface);
      text-decoration: none;
      color: var(--ink);
    }
    .trip:hover {
      border-color: var(--brand);
    }
    .trip p {
      margin: 4px 0;
    }
    .dates {
      font-variant-numeric: tabular-nums;
    }
    .days {
      display: block;
      margin-top: 16px;
      font-size: 0.875rem;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }
    .empty {
      padding: 24px 0;
      border-top: 1px solid var(--border-subtle);
    }
    .empty p {
      margin: 0;
    }
    .warning {
      padding: 14px 16px;
      background: var(--warning-bg);
      color: var(--ink);
      border-radius: var(--radius-banner);
    }
    footer {
      margin-top: 32px;
      color: var(--ink-muted);
      font-size: 0.9rem;
    }
    button {
      padding: 10px 18px;
      border-radius: var(--radius-button);
      border: 1px solid var(--border-control);
      background: var(--bg-surface);
      color: var(--ink);
      font: inherit;
      cursor: pointer;
    }
    @media (max-width: 600px) {
      header {
        align-items: start;
        flex-direction: column;
      }
    }
  `,
})
export class TripListPage {
  readonly catalog = inject(TripCatalog);
  constructor() {
    void this.catalog.load();
  }
}
