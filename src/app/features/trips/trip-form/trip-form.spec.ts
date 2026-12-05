import { TestBed } from '@angular/core/testing';
import { TripForm } from './trip-form';

describe('TripForm', () => {
  async function setup() {
    await TestBed.configureTestingModule({ imports: [TripForm] }).compileComponents();
    const fixture = TestBed.createComponent(TripForm);
    await fixture.whenStable();
    return { fixture, form: fixture.componentInstance };
  }
  const values = {
    title: 'Rome',
    destination: 'Italy',
    startDate: '2027-04-01',
    endDate: '2027-04-03',
    timeZone: 'Europe/Rome',
    currency: 'EUR' as const,
    budget: '1500.29',
  };
  it('converts budget exactly and retains entered data until navigation', async () => {
    const { form } = await setup();
    const submit = vi.fn();
    form.submitted.subscribe(submit);
    form.form.setValue(values);
    form.submit();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ budgetMinor: 150029, currency: 'EUR' }),
    );
    expect(form.form.controls.title.value).toBe('Rome');
  });
  it('rejects reversed dates and revalidates budget when currency changes', async () => {
    const { form } = await setup();
    const submit = vi.fn();
    form.submitted.subscribe(submit);
    form.form.setValue({ ...values, endDate: '2027-03-31' });
    form.submit();
    expect(form.form.hasError('dateRange')).toBe(true);
    expect(submit).not.toHaveBeenCalled();
    form.form.controls.endDate.setValue('2027-04-03');
    form.form.controls.currency.setValue('JPY');
    expect(form.form.controls.budget.invalid).toBe(true);
    form.form.controls.budget.setValue('0');
    expect(form.form.valid).toBe(true);
  });
  it('preserves values after errors and suppresses submission while busy', async () => {
    const { fixture, form } = await setup();
    form.form.setValue(values);
    const submit = vi.fn();
    form.submitted.subscribe(submit);
    fixture.componentRef.setInput('busy', true);
    fixture.componentRef.setInput('saveError', 'Storage unavailable');
    await fixture.whenStable();
    form.submit();
    expect(submit).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Storage unavailable',
    );
    expect(form.form.controls.title.value).toBe('Rome');
  });

  it('shows GMT +7 option when typing Bangkok or Thailand and resolves city input on submit', async () => {
    const { fixture, form } = await setup();
    const submit = vi.fn();
    form.submitted.subscribe(submit);

    const zoneInput = fixture.nativeElement.querySelector(
      '#trip-time-zone',
    ) as HTMLInputElement;
    zoneInput.dispatchEvent(new Event('focus'));
    zoneInput.value = 'Bangkok';
    zoneInput.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    const listbox = fixture.nativeElement.querySelector('#time-zone-listbox') as HTMLElement;
    expect(listbox?.textContent).toContain('GMT +7');
    expect(listbox?.textContent).toContain('Bangkok, Thailand');

    form.form.setValue({ ...values, destination: 'Bangkok', timeZone: 'Bangkok' });
    form.submit();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ destination: 'Bangkok', timeZone: 'Asia/Bangkok' }),
    );
  });
});
