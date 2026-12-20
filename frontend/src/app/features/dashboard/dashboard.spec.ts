import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingView } from '../../core/api/api.models';
import { environment } from '../../../environments/environment';
import { Dashboard, POLL_INTERVAL_MS } from './dashboard';

const ROOMS_URL = `${environment.apiUrl}/rooms`;
const isBookingsList = (request: { method: string; url: string }) =>
  request.method === 'GET' && request.url === `${environment.apiUrl}/bookings`;

describe('Dashboard', () => {
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<Dashboard>;
  let tabHidden = false;

  beforeEach(() => {
    vi.useFakeTimers();
    tabHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => tabHidden });
    localStorage.clear();
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  function setLoggedInUser(role: 'member' | 'manager'): void {
    localStorage.setItem(
      'meeting-rooms.auth',
      JSON.stringify({ token: 't', user: { id: 99, email: `${role}@test`, role, companyId: null } }),
    );
  }

  function createDashboard(bookings: BookingView[] = []): void {
    TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Dashboard);
    httpTesting.expectOne(ROOMS_URL).flush({ serverTime: new Date().toISOString(), rooms: [{ id: 1, name: 'Room A' }] });
    httpTesting.expectOne(isBookingsList).flush({ serverTime: new Date().toISOString(), bookings });
    fixture.detectChanges();
  }

  const pendingBookingRequests = (): TestRequest[] => httpTesting.match(isBookingsList);
  const flushBookings = (request: TestRequest) =>
    request.flush({ serverTime: new Date().toISOString(), bookings: [] });
  const setTabHidden = (hidden: boolean) => {
    tabHidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('polls bookings every 10 seconds, never overlapping requests', () => {
    createDashboard();

    vi.advanceTimersByTime(POLL_INTERVAL_MS);
    const first = pendingBookingRequests();
    expect(first).toHaveLength(1);

    // The previous request is still in flight, so this tick is skipped.
    vi.advanceTimersByTime(POLL_INTERVAL_MS);
    expect(pendingBookingRequests()).toHaveLength(0);

    flushBookings(first[0]);
    vi.advanceTimersByTime(POLL_INTERVAL_MS);
    const next = pendingBookingRequests();
    expect(next).toHaveLength(1);
    flushBookings(next[0]);
  });

  it('pauses while the tab is hidden and refetches immediately when it becomes visible', () => {
    createDashboard();

    setTabHidden(true);
    vi.advanceTimersByTime(POLL_INTERVAL_MS * 3);
    expect(pendingBookingRequests()).toHaveLength(0);

    setTabHidden(false);
    const immediate = pendingBookingRequests();
    expect(immediate).toHaveLength(1);
    flushBookings(immediate[0]);

    vi.advanceTimersByTime(POLL_INTERVAL_MS);
    const resumed = pendingBookingRequests();
    expect(resumed).toHaveLength(1);
    flushBookings(resumed[0]);
  });

  it('stops polling when destroyed', () => {
    createDashboard();
    fixture.destroy();

    vi.advanceTimersByTime(POLL_INTERVAL_MS * 3);
    setTabHidden(false);
    expect(pendingBookingRequests()).toHaveLength(0);
  });

  it('keeps the last data and shows a hint when a poll fails', () => {
    createDashboard();

    vi.advanceTimersByTime(POLL_INTERVAL_MS);
    pendingBookingRequests()[0].flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain("Couldn't refresh");
    expect(text).toContain('Room A');
    expect(text).not.toContain('Loading');
  });

  const futureBooking = (extra: Partial<BookingView> = {}): BookingView => ({
    id: 7,
    roomId: 1,
    startTime: new Date(Date.now() + 60 * 60_000).toISOString(),
    endTime: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    isMine: false,
    ...extra,
  });

  it('shows the manager the booker, the company and a Cancel button', () => {
    setLoggedInUser('manager');
    createDashboard([
      futureBooking({ user: { id: 2, email: 'dana@acme.test' }, company: { id: 1, name: 'Acme' } }),
    ]);

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('dana@acme.test · Acme');
    expect([...element.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Cancel')).toBe(true);
  });

  it('shows members no booker details and no Cancel buttons', () => {
    setLoggedInUser('member');
    createDashboard([futureBooking()]);

    const element = fixture.nativeElement as HTMLElement;
    expect([...element.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Cancel')).toBe(false);
    expect(element.querySelector('.booker')).toBeNull();
  });
});
