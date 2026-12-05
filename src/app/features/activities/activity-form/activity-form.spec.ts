import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivityForm, ActivityFormContext } from './activity-form';
import { ActivityDraft } from '../../../core/domain/trip';
import { createDemoTrip } from '../../../core/data/demo-trip';
import { dayId } from '../../../core/domain/primitives';

describe('ActivityForm', () => {
  let fixture: ComponentFixture<ActivityForm>;
  let component: ActivityForm;
  const context: ActivityFormContext = {
    dayId: dayId('day-5'),
    dayTitle: 'Final day',
    date: '2027-04-09',
    currency: 'JPY',
    activity: null,
  };
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ActivityForm] }).compileComponents();
    fixture = TestBed.createComponent(ActivityForm);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('context', context);
    await fixture.whenStable();
  });

  it('emits validated data without accessing a store and waits for save acknowledgement', async () => {
    let submitted: ActivityDraft | undefined;
    component.submitted.subscribe((value) => {
      submitted = value;
    });
    component.form.setValue({ title: ' Coffee ', time: '10:00', category: 'food', cost: '600' });
    component.submit();
    expect(submitted).toEqual({ title: 'Coffee', time: '10:00', category: 'food', costMinor: 600 });
    expect(component.form.controls.title.value).toBe(' Coffee ');
    fixture.componentRef.setInput('completed', 1);
    await fixture.whenStable();
    expect(component.form.controls.title.value).toBe('');
  });

  it('uses shared validation and renders errors without emitting invalid data', async () => {
    const submitted = vi.fn();
    component.submitted.subscribe(submitted);
    component.form.setValue({ title: ' ', time: '25:00', category: 'food', cost: '-1' });
    component.submit();
    await fixture.whenStable();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelectorAll('[aria-invalid="true"]')).toHaveLength(3);
  });

  it('supports editing and decimal currencies and retains fields on save failure', async () => {
    fixture.componentRef.setInput('context', {
      ...context,
      currency: 'AUD',
      activity: createDemoTrip().activities[1],
    });
    await fixture.whenStable();
    expect(component.form.controls.cost.value).toBe('15.00');
    let submitted: ActivityDraft | undefined;
    component.submitted.subscribe((value) => {
      submitted = value;
    });
    component.form.controls.cost.setValue('15.50');
    component.submit();
    expect(submitted?.costMinor).toBe(1550);
    fixture.componentRef.setInput('saveError', 'Storage is full.');
    await fixture.whenStable();
    expect(component.form.controls.cost.value).toBe('15.50');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Storage is full.',
    );
  });

  it('prevents submissions while saving and allows zero-cost activities', async () => {
    const submitted = vi.fn();
    component.submitted.subscribe(submitted);
    component.form.setValue({ title: 'Walk', time: '09:00', category: 'sightseeing', cost: '0' });
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    component.submit();
    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    fixture.componentRef.setInput('busy', false);
    await fixture.whenStable();
    component.submit();
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ costMinor: 0 }));
  });

  it('emits optional place coordinates, travel mode and notes and validates coordinate pairs', async () => {
    let submitted: ActivityDraft | undefined;
    component.submitted.subscribe((value) => {
      submitted = value;
    });
    component.form.setValue({
      title: 'Skytree',
      time: '18:00',
      category: 'sightseeing',
      cost: '2100',
    });
    component.extras.patchValue({
      placeName: 'Tokyo Skytree',
      latitude: '95',
      longitude: '139.8107',
      travelMode: 'transit',
      notes: ' Book sunset deck ',
    });
    component.submit();
    expect(submitted).toBeUndefined();
    expect(component.coordError()).toContain('latitude');

    fixture.componentRef.setInput('pickedCoordinates', {
      latitude: 35.7101,
      longitude: 139.8107,
    });
    await fixture.whenStable();
    component.submit();
    expect(submitted).toEqual({
      title: 'Skytree',
      time: '18:00',
      category: 'sightseeing',
      costMinor: 2100,
      place: {
        name: 'Tokyo Skytree',
        coordinates: { latitude: 35.7101, longitude: 139.8107 },
      },
      travelMode: 'transit',
      notes: 'Book sunset deck',
    });
  });
});
