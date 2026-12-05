import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Activity } from '../../../core/domain/trip';
import { CurrencyCode } from '../../../core/domain/money';
import { MoneyPipe } from '../../../shared/money.pipe';

@Component({
  selector: 'app-activity-card',
  imports: [MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="activity" [class.active]="active()">
      <div class="activity-time">
        <time>{{ activity().time }}</time>
        @if (reorderable() && !disabled()) {
          <span
            class="drag-handle"
            draggable="true"
            aria-hidden="true"
            [attr.title]="'Drag to reorder ' + activity().title"
            >⠿</span
          >
        }
      </div>
      <div>
        <div class="title-row">
          @if (stopNumber(); as stop) {
            <button
              type="button"
              class="stop-pin"
              [class.active-pin]="active()"
              (click)="focusStop.emit(activity())"
              [attr.aria-label]="'Highlight stop ' + stop + ' on map'"
            >
              {{ stop }}
            </button>
          }
          <h3>{{ activity().title }}</h3>
        </div>
        <p class="meta">
          <span class="category">{{ activity().category }}</span>
          @if (activity().place; as place) {
            <span> · {{ place.name }}</span>
          }
        </p>
        @if (activity().notes) {
          <p class="notes">{{ activity().notes }}</p>
        }
        <div class="actions">
          <button
            type="button"
            [disabled]="disabled()"
            (click)="edit.emit(activity())"
            [attr.aria-label]="'Edit ' + activity().title"
          >
            Edit
          </button>
          <button
            type="button"
            [disabled]="disabled()"
            (click)="remove.emit(activity())"
            [attr.aria-label]="'Delete ' + activity().title"
          >
            Delete
          </button>
          @if (canMoveUp()) {
            <button
              type="button"
              [disabled]="disabled()"
              (click)="moveUp.emit(activity())"
              [attr.aria-label]="'Move ' + activity().title + ' earlier'"
            >
              Move up
            </button>
          }
          @if (canMoveDown()) {
            <button
              type="button"
              [disabled]="disabled()"
              (click)="moveDown.emit(activity())"
              [attr.aria-label]="'Move ' + activity().title + ' later'"
            >
              Move down
            </button>
          }
        </div>
      </div>
      <strong>{{ activity().costMinor | money: currency() }}</strong>
    </article>
  `,
  styles: `
    .activity {
      display: grid;
      grid-template-columns: 58px 1fr auto;
      gap: 16px;
      align-items: baseline;
      border-bottom: 1px solid var(--border-subtle);
      padding: 18px 0;
    }
    .activity.active {
      background: var(--bg-hover);
      margin: 0 -10px;
      padding: 18px 10px;
      border-radius: var(--radius-banner);
    }
    time {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }
    .activity-time {
      display: grid;
      justify-items: start;
      gap: 4px;
    }
    .drag-handle {
      color: var(--ink-muted);
      cursor: grab;
      font-size: 1.25rem;
      line-height: 1;
      padding: 4px 7px;
      border-radius: 4px;
      user-select: none;
    }
    .drag-handle:hover {
      background: var(--bg-subtle);
      color: var(--ink);
    }
    .drag-handle:active {
      cursor: grabbing;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 4px;
    }
    .stop-pin {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 999px;
      background: var(--brand);
      color: #fff;
      font-size: 0.75rem;
      font-weight: 700;
      text-decoration: none;
      flex-shrink: 0;
    }
    .stop-pin.active-pin {
      background: var(--focus-ring);
    }
    .stop-pin:hover {
      text-decoration: none;
      opacity: 0.9;
    }
    h3 {
      margin: 0;
      font-size: 1.08rem;
    }
    p {
      color: var(--ink-muted);
      margin: 4px 0;
      line-height: 1.5;
    }
    .meta {
      font-size: 0.9rem;
    }
    .category {
      text-transform: capitalize;
    }
    .notes {
      font-size: 0.875rem;
    }
    strong {
      font-variant-numeric: tabular-nums;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 8px;
    }
    button {
      padding: 2px 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--brand);
      cursor: pointer;
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
    }
    button:hover {
      text-decoration: underline;
    }
    @media (max-width: 600px) {
      .activity {
        grid-template-columns: 52px 1fr;
        padding: 16px 0;
        gap: 12px;
      }
      strong {
        grid-column: 2;
      }
    }
  `,
})
export class ActivityCard {
  readonly activity = input.required<Activity>();
  readonly currency = input.required<CurrencyCode>();
  readonly disabled = input(false);
  readonly stopNumber = input<number | null>(null);
  readonly active = input(false);
  readonly reorderable = input(false);
  readonly canMoveUp = input(false);
  readonly canMoveDown = input(false);
  readonly edit = output<Activity>();
  readonly remove = output<Activity>();
  readonly focusStop = output<Activity>();
  readonly moveUp = output<Activity>();
  readonly moveDown = output<Activity>();
}
