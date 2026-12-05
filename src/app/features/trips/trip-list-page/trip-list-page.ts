import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TripSummary } from '../../../core/domain/trip-creation';
import { LegacyImportReport, LegacyTripImport } from '../../../core/state/legacy-trip-import';
import { TripCatalog } from '../../../core/state/trip-catalog';

@Component({
  selector: 'app-trip-list-page',
  imports: [RouterLink],
  providers: [TripCatalog, LegacyTripImport],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <header>
        <div>
          <h1>My trips</h1>
          <p>Open a saved itinerary or create a new trip.</p>
        </div>
        <a class="primary" routerLink="/trips/new">Create trip</a>
      </header>
      @if (legacyImport.pending() > 0 || legacyImport.importing()) {
        <section
          class="import-banner"
          aria-label="Import browser trips"
          [attr.aria-busy]="legacyImport.importing()"
        >
          <p>
            {{ legacyImport.pending() }} {{ legacyImport.pending() === 1 ? 'trip' : 'trips' }}
            saved in this browser can be copied into your account. The browser copies will be kept.
          </p>
          <button
            type="button"
            [disabled]="
              legacyImport.importing() || catalog.deleting() !== null || pendingDelete() !== null
            "
            (click)="importBrowserTrips()"
          >
            {{ legacyImport.importing() ? 'Importing…' : 'Import browser trips' }}
          </button>
        </section>
      }
      @if (legacyImport.unreadable() > 0 && !importReport()) {
        <p class="warning" role="status">
          Unreadable browser records left untouched: {{ legacyImport.unreadable() }}.
        </p>
      }
      @if (importReport(); as report) {
        <p class="notice" role="status" aria-label="Browser trip import result">
          Imported: {{ report.imported }}. Already in the catalog: {{ report.skipped }}. Could not
          import: {{ report.failed }}. Unreadable browser records: {{ report.unreadable }}.
        </p>
      }
      @if (importError(); as error) {
        <p class="error-banner" role="alert">{{ error }}</p>
      }
      @let state = catalog.state();
      @if (state.status === 'ready') {
        @if (state.listing.unreadableCount > 0) {
          <p class="warning" role="status">
            {{ state.listing.unreadableCount }} saved trip record(s) could not be opened. They have
            been preserved.
          </p>
        }
        @if (deleteError(); as error) {
          <p class="error-banner" role="alert">{{ error }}</p>
        }
        @if (pendingDelete(); as target) {
          <section class="confirmation" role="alert" aria-label="Confirm trip deletion">
            <p>Delete “{{ target.title }}”? This will remove the itinerary and its activities.</p>
            <div class="confirm-actions">
              <button
                type="button"
                class="danger-btn"
                [disabled]="catalog.deleting() !== null || legacyImport.importing()"
                (click)="confirmDelete()"
              >
                {{ catalog.deleting() === target.id ? 'Deleting…' : 'Delete trip' }}
              </button>
              <button
                type="button"
                [disabled]="catalog.deleting() !== null || legacyImport.importing()"
                (click)="pendingDelete.set(null)"
              >
                Cancel
              </button>
            </div>
          </section>
        }
        <div class="trips">
          @for (trip of state.listing.trips; track trip.id) {
            <article class="trip">
              <a class="trip-link" [routerLink]="['/trips', trip.id]">
                <h2>{{ trip.title }}</h2>
                <p>{{ trip.destination }}</p>
                <p class="dates">
                  {{ trip.startDate ?? 'No dates yet' }}
                  @if (trip.endDate) {
                    – {{ trip.endDate }}
                  }
                </p>
              </a>
              <div class="card-footer">
                <span class="days"
                  >{{ trip.dayCount }} {{ trip.dayCount === 1 ? 'day' : 'days' }}</span
                >
                <button
                  type="button"
                  class="delete-link"
                  [disabled]="catalog.deleting() !== null || legacyImport.importing()"
                  [attr.aria-label]="'Delete ' + trip.title"
                  (click)="requestDelete(trip)"
                >
                  Delete
                </button>
              </div>
            </article>
          } @empty {
            <section class="empty">
              <h2>Where would you like to go?</h2>
              <p>Create your first trip to start planning activities and tracking your budget.</p>
            </section>
          }
        </div>
        @if (notice()) {
          <p class="notice" role="status">{{ notice() }}</p>
        }
      } @else if (state.status === 'error') {
        <section role="alert">
          <p>{{ state.error.message }}</p>
          <button type="button" (click)="loadTrips()">Retry</button>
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
      max-width: 1340px;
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
      color: #fff;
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
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 24px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-surface);
    }
    .trip:hover {
      border-color: var(--brand);
    }
    .trip-link {
      text-decoration: none;
      color: var(--ink);
      display: block;
    }
    .trip p {
      margin: 4px 0;
    }
    .dates {
      font-variant-numeric: tabular-nums;
    }
    .card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-top: 18px;
      padding-top: 12px;
      border-top: 1px solid var(--border-subtle);
    }
    .days {
      font-size: 0.875rem;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }
    .delete-link {
      padding: 2px 0;
      border: 0;
      background: transparent;
      color: var(--danger-ink);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }
    .delete-link:hover {
      text-decoration: underline;
    }
    .import-banner,
    .confirmation {
      padding: 18px 20px;
      margin-bottom: 24px;
      background: var(--bg-surface);
      border: 1px solid var(--warning-border);
      border-radius: var(--radius-banner);
    }
    .import-banner p,
    .confirmation p {
      margin: 0 0 12px;
      color: var(--ink);
    }
    .confirm-actions {
      display: flex;
      gap: 12px;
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
    .error-banner {
      padding: 14px 16px;
      background: var(--danger-bg);
      color: var(--danger-ink);
      border-radius: var(--radius-banner);
    }
    .notice {
      margin-top: 18px;
      color: var(--brand);
    }
    footer {
      margin-top: 32px;
      color: var(--ink-muted);
      font-size: 0.9rem;
    }
    button {
      padding: 9px 16px;
      border-radius: var(--radius-button);
      border: 1px solid var(--border-control);
      background: var(--bg-surface);
      color: var(--ink);
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
    .danger-btn {
      background: var(--danger-border);
      border-color: var(--danger-border);
      color: #fff;
      font-weight: 600;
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
  readonly legacyImport = inject(LegacyTripImport);
  readonly importReport = signal<LegacyImportReport | null>(null);
  readonly importError = signal<string | null>(null);
  readonly pendingDelete = signal<TripSummary | null>(null);
  readonly deleteError = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  constructor() {
    this.loadTrips();
  }

  loadTrips(): void {
    void this.catalog.load();
    void this.legacyImport.scan();
  }

  async importBrowserTrips(): Promise<void> {
    if (this.legacyImport.importing() || this.catalog.deleting() !== null || this.pendingDelete()) {
      return;
    }
    this.importReport.set(null);
    this.importError.set(null);
    const result = await this.legacyImport.importAll();
    if (result.ok) {
      this.importReport.set(result.value);
      await this.catalog.load();
    } else {
      this.importError.set(result.error.message);
    }
  }

  requestDelete(trip: TripSummary): void {
    this.deleteError.set(null);
    this.notice.set(null);
    this.pendingDelete.set(trip);
  }

  async confirmDelete(): Promise<void> {
    const target = this.pendingDelete();
    if (!target) return;
    this.deleteError.set(null);
    const result = await this.catalog.remove(target.id);
    if (result.ok) {
      this.pendingDelete.set(null);
      void this.legacyImport.scan();
      this.notice.set(`Deleted “${target.title}”.`);
    } else {
      if (result.error.code === 'conflict' || result.error.code === 'not-found') {
        this.pendingDelete.set(null);
      }
      this.deleteError.set(result.error.message);
    }
  }
}
