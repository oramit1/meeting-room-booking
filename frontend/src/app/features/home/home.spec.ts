import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Home } from './home';

describe('Home', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function renderWith(respond: (request: ReturnType<HttpTestingController['expectOne']>) => void) {
    const fixture = TestBed.createComponent(Home);
    respond(httpTesting.expectOne(`${environment.apiUrl}/health`));
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent;
  }

  it('shows API and DB status when healthy', async () => {
    const text = await renderWith((request) =>
      request.flush({ status: 'ok', db: 'up', serverTime: new Date().toISOString() }),
    );
    expect(text).toContain('API: ok / DB: up');
  });

  it('shows DB down on 503', async () => {
    const text = await renderWith((request) =>
      request.flush({ status: 'error', db: 'down' }, { status: 503, statusText: 'Service Unavailable' }),
    );
    expect(text).toContain('API: ok / DB: down');
  });
});
