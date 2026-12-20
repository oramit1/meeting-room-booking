import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HealthService } from '../../core/api/health.service';

// Temporary page that proves the frontend can reach the API and the API can reach the DB.
@Component({
  selector: 'app-home',
  template: '<p>{{ message() }}</p>',
})
export class Home {
  private readonly healthService = inject(HealthService);
  protected readonly message = signal('Checking API…');

  constructor() {
    this.healthService
      .getHealth()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (health) => this.message.set(`API: ${health.status} / DB: ${health.db}`),
        error: (error: HttpErrorResponse) =>
          this.message.set(
            // 503 means the API answered but the DB is down; status 0 means the API is unreachable.
            error.status === 503 ? 'API: ok / DB: down' : `API unreachable (${error.status || 'network error'})`,
          ),
      });
  }
}
