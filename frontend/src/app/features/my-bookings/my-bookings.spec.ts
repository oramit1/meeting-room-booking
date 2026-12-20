import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MyBooking } from '../../core/api/api.models';
import { ConfirmDialogService } from '../../shared/dialog/confirm-dialog.service';
import { environment } from '../../../environments/environment';
import { MyBookings } from './my-bookings';

const MINE_URL = `${environment.apiUrl}/bookings/me`;
const HOUR = 60 * 60_000;

const booking = (id: number, startOffsetHours: number, extra: Partial<MyBooking> = {}): MyBooking => ({
  id,
  roomId: 1,
  roomName: `Room ${id}`,
  startTime: new Date(Date.now() + startOffsetHours * HOUR).toISOString(),
  endTime: new Date(Date.now() + (startOffsetHours + 1) * HOUR).toISOString(),
  status: 'active',
  cancelledByManager: false,
  ...extra,
});

describe('MyBookings', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<MyBookings>;
  let element: HTMLElement;

  async function render(bookings: MyBooking[]): Promise<void> {
    TestBed.configureTestingModule({
      imports: [MyBookings],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyBookings);
    httpTesting.expectOne(MINE_URL).flush({ serverTime: new Date().toISOString(), bookings });
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  }

  const panelText = () => element.querySelector('[role="tabpanel"]')?.textContent ?? '';
  async function openTab(name: 'Upcoming' | 'Past and cancelled'): Promise<void> {
    [...element.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((tab) => tab.textContent?.trim().startsWith(name))
      ?.click();
    await fixture.whenStable();
  }
  const answerConfirm = (confirmed: boolean) =>
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(confirmed);
  /** Lets the awaited confirm() resolve before checking requests. */
  const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve));
  const cancelButtons = () =>
    [...element.querySelectorAll('button')].filter((button) => button.textContent?.trim() === 'Cancel');

  afterEach(() => {
    httpTesting.verify();
    vi.restoreAllMocks();
  });

  it('splits upcoming from past and cancelled, with status badges', async () => {
    await render([
      booking(1, 5),
      booking(2, -5),
      booking(3, 3, { status: 'cancelled', cancelledByManager: true }),
      booking(4, 2, { status: 'cancelled' }),
    ]);

    expect(panelText()).toContain('Room 1');
    expect(panelText()).toContain('Active');
    await openTab('Past and cancelled');
    const past = panelText();
    expect(past).toContain('Room 2');
    expect(past).toContain('Cancelled by space manager');
    expect(past).toContain('Room 4');
  });

  it('offers Cancel only on active bookings that have not started', async () => {
    // Room 2 is in progress: still upcoming (it hasn't ended) but no longer cancellable.
    await render([booking(1, 5), { ...booking(2, -0.5) }, booking(3, 3, { status: 'cancelled' })]);
    expect(cancelButtons()).toHaveLength(1);
  });

  it('cancels after confirmation and reloads the list', async () => {
    await render([booking(1, 5)]);
    answerConfirm(true);

    cancelButtons()[0].click();
    await flushMicrotasks();
    httpTesting
      .expectOne({ method: 'POST', url: `${environment.apiUrl}/bookings/1/cancel` })
      .flush({ serverTime: new Date().toISOString(), booking: {} });
    httpTesting.expectOne(MINE_URL).flush({
      serverTime: new Date().toISOString(),
      bookings: [booking(1, 5, { status: 'cancelled' })],
    });
    await fixture.whenStable();

    expect(cancelButtons()).toHaveLength(0);
  });

  it('does nothing when the confirmation is declined', async () => {
    await render([booking(1, 5)]);
    answerConfirm(false);

    cancelButtons()[0].click();
    await flushMicrotasks();
    httpTesting.expectNone(`${environment.apiUrl}/bookings/1/cancel`);
  });

  it('on 400 shows the server message and reloads', async () => {
    await render([booking(1, 5)]);
    answerConfirm(true);

    cancelButtons()[0].click();
    await flushMicrotasks();
    httpTesting
      .expectOne(`${environment.apiUrl}/bookings/1/cancel`)
      .flush({ message: "This booking has already started and can't be cancelled" }, { status: 400, statusText: 'Bad Request' });
    httpTesting.expectOne(MINE_URL).flush({ serverTime: new Date().toISOString(), bookings: [] });
    await fixture.whenStable();

    expect(element.textContent).toContain("This booking has already started and can't be cancelled");
  });
});
