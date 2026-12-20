import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';

describe('app routes', () => {
  const loggedIn = signal(false);

  // No router outlet is rendered, so navigation resolves guards and redirects without creating pages.
  const navigate = async (url: string): Promise<string> => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    return router.url;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: AuthService, useValue: { isLoggedIn: loggedIn.asReadonly() } }],
    });
  });

  it('/ goes to /dashboard when logged in', async () => {
    loggedIn.set(true);
    expect(await navigate('/')).toBe('/dashboard');
  });

  it('/ goes to /login when logged out', async () => {
    loggedIn.set(false);
    expect(await navigate('/')).toBe('/login');
  });

  it('an unknown URL goes to /dashboard when logged in', async () => {
    loggedIn.set(true);
    expect(await navigate('/nonexistent')).toBe('/dashboard');
  });

  it('an unknown URL goes to /login when logged out', async () => {
    loggedIn.set(false);
    expect(await navigate('/nonexistent/deeper')).toBe('/login');
  });
});
