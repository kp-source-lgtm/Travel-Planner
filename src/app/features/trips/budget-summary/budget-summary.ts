import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BudgetSummary as Budget } from '../../../core/domain/trip';
import { CurrencyCode } from '../../../core/domain/money';
import { MoneyPipe } from '../../../shared/money.pipe';

@Component({
  selector: 'app-budget-summary',
  imports: [MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="budget" aria-label="Trip budget">
      <article>
        <span>Trip budget</span><strong>{{ budgetMinor() | money: currency() }}</strong>
      </article>
      <article>
        <span>Planned spending</span
        ><strong>{{ summary().plannedMinor | money: currency() }}</strong>
      </article>
      <article [class.over-budget]="summary().isOverBudget">
        <span>Remaining</span><strong>{{ summary().remainingMinor | money: currency() }}</strong>
      </article>
    </section>
  `,
  styles: `
    .budget {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
      margin: 28px 0 32px;
      padding: 20px 0;
      border-top: 1px solid var(--border-subtle);
      border-bottom: 1px solid var(--border-subtle);
    }
    article {
      padding: 0;
    }
    article + article {
      padding-left: 24px;
      border-left: 1px solid var(--border-subtle);
    }
    span,
    strong {
      display: block;
    }
    span {
      color: var(--ink-muted);
      font-size: 0.875rem;
    }
    strong {
      margin-top: 6px;
      font-size: 1.6rem;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }
    .over-budget {
      padding: 12px 16px;
      margin: -12px 0;
      border-left: 0;
      background: var(--danger-bg);
      color: var(--danger-ink);
      border-radius: var(--radius-banner);
    }
    .over-budget span {
      color: var(--danger-ink);
    }
    @media (max-width: 600px) {
      .budget {
        grid-template-columns: 1fr;
        gap: 12px;
        padding: 16px 0;
      }
      article,
      article + article {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        padding: 0;
        border-left: 0;
      }
      .over-budget {
        margin: 0;
        padding: 10px 12px;
      }
      strong {
        margin: 0;
        font-size: 1.25rem;
      }
    }
  `,
})
export class BudgetSummary {
  readonly budgetMinor = input.required<number>();
  readonly summary = input.required<Budget>();
  readonly currency = input.required<CurrencyCode>();
}
