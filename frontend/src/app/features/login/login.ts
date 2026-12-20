import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { environment } from '../../../environments/environment';
import { Button } from '../../shared/button/button';
import { Icon } from '../../shared/icons/icon';

/** The seeded accounts, offered as shortcuts in development builds only. */
const DEMO_ACCOUNTS = ['dana@acme.test', 'yossi@acme.test', 'noa@globex.test', 'manager@space.test'];

@Component({
  selector: 'app-login',
  imports: [Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './login.scss',
  template: `
    <div class="page">
      <section class="card">
        <div class="logo" aria-hidden="true"><app-icon name="door" /></div>
        <h1>Log in to Meeting Rooms</h1>
        <p class="subtitle">Book a room for your team in a few seconds.</p>

        <form class="form" (submit)="submit($event)">
          <div class="field">
            <label for="email">Work email</label>
            <input
              #emailInput
              id="email"
              class="input"
              type="email"
              autocomplete="email"
              placeholder="you@company.com"
              required
              [value]="email()"
              [attr.aria-invalid]="errorMessage() ? 'true' : null"
              [attr.aria-describedby]="errorMessage() ? 'email-error' : null"
              (input)="onEmailInput($event)"
            />
            @if (errorMessage(); as message) {
              <p id="email-error" class="field-error" role="alert">{{ message }}</p>
            }
          </div>
          <app-button type="submit" variant="primary" [fullWidth]="true" [loading]="submitting()"
            [disabled]="!email().trim()">
            Log in
          </app-button>
        </form>
      </section>

      @if (showDemoAccounts) {
        <section class="demo" aria-labelledby="demo-title">
          <h2 id="demo-title">Demo accounts</h2>
          <div class="chips">
            @for (account of demoAccounts; track account) {
              <button type="button" class="chip" (click)="useDemoAccount(account)">{{ account }}</button>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly emailInput = viewChild.required<ElementRef<HTMLInputElement>>('emailInput');

  protected readonly email = signal('');
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly showDemoAccounts = !environment.production;
  protected readonly demoAccounts = DEMO_ACCOUNTS;

  constructor() {
    afterNextRender(() => this.emailInput().nativeElement.focus());
  }

  protected onEmailInput(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value);
    this.errorMessage.set(null);
  }

  protected useDemoAccount(email: string): void {
    this.email.set(email);
    this.errorMessage.set(null);
    this.emailInput().nativeElement.focus();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.submitting() || !this.email().trim()) {
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.authService.login(this.email()).subscribe({
      next: () => void this.router.navigate(['/dashboard']),
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.errorMessage.set(loginErrorMessage(error));
      },
    });
  }
}

function loginErrorMessage(error: HttpErrorResponse): string {
  switch (error.status) {
    case 401:
      return 'Unknown email';
    case 400:
      return 'Please enter a valid email';
    case 0:
      return "Couldn't reach the server";
    default:
      return 'Something went wrong. Please try again.';
  }
}
