import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TripCatalog } from '../../../core/state/trip-catalog';
import { CreateTripInput } from '../../../core/domain/trip-creation';
import { TripForm } from '../trip-form/trip-form';

@Component({
  selector: 'app-create-trip-page',
  imports: [TripForm, RouterLink],
  providers: [TripCatalog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <a routerLink="/trips">← My trips</a>
      <h1>Plan your own trip</h1>
      <p>
        Choose where and when. We’ll create an empty itinerary for every day, ready for your
        activities.
      </p>
      <app-trip-form
        [busy]="catalog.creating()"
        [saveError]="error()"
        (dirtyChange)="dirty.set($event)"
        (submitted)="create($event)"
      />
    </main>
  `,
  styles: `
    main {
      max-width: 850px;
      margin: auto;
      padding: 40px 24px 56px;
    }
    h1 {
      font-size: clamp(2rem, 4.5vw, 3rem);
      letter-spacing: -0.03em;
      margin: 16px 0 8px;
    }
    p {
      color: var(--ink-muted);
      line-height: 1.6;
      margin: 0 0 28px;
    }
    a {
      color: var(--brand);
      text-decoration: none;
      font-weight: 500;
    }
    a:hover {
      text-decoration: underline;
    }
  `,
})
export class CreateTripPage {
  readonly catalog = inject(TripCatalog);
  private readonly router = inject(Router);
  readonly dirty = signal(false);
  readonly error = signal<string | null>(null);

  async create(input: CreateTripInput): Promise<void> {
    if (this.catalog.creating()) return;
    this.error.set(null);
    const result = await this.catalog.create(input);
    if (result.ok) {
      this.dirty.set(false);
      await this.router.navigate(['/trips', result.value]);
    } else this.error.set(result.error.message);
  }
  canLeave(): boolean {
    return (
      !this.catalog.creating() &&
      (!this.dirty() || globalThis.confirm('Discard this unfinished trip?'))
    );
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.catalog.creating()) event.preventDefault();
  }
}
