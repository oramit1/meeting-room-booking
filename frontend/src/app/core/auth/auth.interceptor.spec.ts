import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { authInterceptor } from './auth.interceptor';
import { ToastService } from '../../shared/toast/toast.service';
import { AuthService } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let authService: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => httpTesting.verify());

  function logIn(): void {
    authService.login('dana@acme.test').subscribe();
    httpTesting.expectOne(`${environment.apiUrl}/auth/login`).flush({
      token: 'jwt-token',
      user: { id: 2, email: 'dana@acme.test', role: 'member', companyId: 1 },
    });
  }

  it('adds the bearer token to API requests', () => {
    logIn();
    http.get(`${environment.apiUrl}/rooms`).subscribe();
    const request = httpTesting.expectOne(`${environment.apiUrl}/rooms`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-token');
    request.flush({});
  });

  it('on 401 clears the session and navigates to /login', () => {
    logIn();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    http.get(`${environment.apiUrl}/rooms`).subscribe({ error: () => undefined });
    httpTesting.expectOne(`${environment.apiUrl}/rooms`).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(authService.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('meeting-rooms.auth')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('shows "session expired" only when a session existed', () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const info = vi.spyOn(TestBed.inject(ToastService), 'info');

    // A wrong email on the login page: no session, so no toast.
    authService.login('nobody@acme.test').subscribe({ error: () => undefined });
    httpTesting.expectOne(`${environment.apiUrl}/auth/login`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(info).not.toHaveBeenCalled();

    logIn();
    http.get(`${environment.apiUrl}/rooms`).subscribe({ error: () => undefined });
    httpTesting.expectOne(`${environment.apiUrl}/rooms`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(info).toHaveBeenCalledWith('Your session expired, please log in again');
  });
});
