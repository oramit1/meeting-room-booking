import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreateBookingRequest } from '../../core/api/api.models';
import { environment } from '../../../environments/environment';
import { BookingForm } from './booking-form';

const BOOKINGS_URL = `${environment.apiUrl}/bookings`;

describe('BookingForm', () => {
  let fixture: ComponentFixture<BookingForm>;
  let httpTesting: HttpTestingController;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BookingForm],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(BookingForm);
    fixture.componentRef.setInput('rooms', [
      { id: 1, name: 'Room A' },
      { id: 2, name: 'Room B' },
    ]);
    fixture.componentRef.setInput('initialRoomId', 1);
    fixture.componentRef.setInput('initialDate', '2030-01-15');
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    await type('#booking-start', '10:00');
    await type('#booking-end', '11:00');
  });

  afterEach(() => httpTesting.verify());

  async function type(selector: string, value: string): Promise<void> {
    const input = element.querySelector<HTMLInputElement>(selector);
    if (!input) {
      throw new Error(`No element ${selector}`);
    }
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    element.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  function expectBookingRequest(): TestRequest {
    return httpTesting.expectOne({ method: 'POST', url: BOOKINGS_URL });
  }

  const body = (request: TestRequest) => request.request.body as CreateBookingRequest;

  it('sends the room, the instants and an idempotency key', async () => {
    await submit();
    const request = expectBookingRequest();

    expect(body(request).roomId).toBe(1);
    expect(new Date(body(request).startTime).getTime()).toBe(new Date('2030-01-15T10:00').getTime());
    expect(body(request).idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    request.flush({ serverTime: new Date().toISOString(), booking: {} }, { status: 201, statusText: 'Created' });
  });

  it('ignores a second submit while the first is in flight', async () => {
    await submit();
    await submit();
    expectBookingRequest().flush({}, { status: 201, statusText: 'Created' });
  });

  it('on a network error, Retry resends the same key and payload', async () => {
    await submit();
    const first = expectBookingRequest();
    first.error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(element.textContent).toContain("Couldn't reach the server");

    [...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Retry')?.click();
    await fixture.whenStable();
    const retry = expectBookingRequest();

    expect(body(retry)).toEqual(body(first));
    retry.flush({}, { status: 200, statusText: 'OK' });
  });

  it('after a 409, shows the conflict and uses a new key for the next attempt', async () => {
    await submit();
    const first = expectBookingRequest();
    first.flush({ message: 'Room is already booked for part of this time' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(element.textContent).toContain('This room is already booked for part of that time');

    await submit();
    const second = expectBookingRequest();
    expect(body(second).idempotencyKey).not.toBe(body(first).idempotencyKey);
    second.flush({}, { status: 201, statusText: 'Created' });
  });

  it('changing the time after a network error starts a new attempt with a new key', async () => {
    await submit();
    const first = expectBookingRequest();
    first.error(new ProgressEvent('error'));
    await fixture.whenStable();

    await type('#booking-end', '11:30');
    await submit();
    const second = expectBookingRequest();
    expect(body(second).idempotencyKey).not.toBe(body(first).idempotencyKey);
    second.flush({}, { status: 201, statusText: 'Created' });
  });

  it('blocks an end before the start on the client', async () => {
    await type('#booking-end', '09:00');
    expect(element.textContent).toContain('End time must be after start time');
    await submit();
    httpTesting.expectNone(BOOKINGS_URL);
  });
});
