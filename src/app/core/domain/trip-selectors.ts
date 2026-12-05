import { Activity, BudgetSummary } from './trip';
import { DayId, immutable } from './primitives';
import { addMoney } from './money';

export function spendingByCategory(activities: readonly Activity[]): BudgetSummary['byCategory'] {
  const totals = { food: 0, transport: 0, accommodation: 0, sightseeing: 0, other: 0 };
  for (const activity of activities)
    totals[activity.category] = addMoney(totals[activity.category], activity.costMinor);
  return immutable(totals);
}
export function summarizeBudget(
  budgetMinor: number,
  totals: BudgetSummary['byCategory'],
): BudgetSummary {
  const plannedMinor = Object.values(totals).reduce(addMoney, 0);
  const remainingMinor = budgetMinor - plannedMinor;
  return immutable({
    plannedMinor,
    remainingMinor,
    isOverBudget: remainingMinor < 0,
    byCategory: totals,
  });
}
/** Build once per activity-array change; selecting a day is then a map lookup. */
export function indexActivities(
  activities: readonly Activity[],
): ReadonlyMap<DayId, readonly Activity[]> {
  const index = new Map<DayId, Activity[]>();
  for (const activity of activities) {
    const group = index.get(activity.dayId) ?? [];
    group.push(activity);
    index.set(activity.dayId, group);
  }
  for (const group of index.values()) immutable(group.sort((a, b) => a.position - b.position));
  return index;
}
