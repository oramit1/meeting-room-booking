import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  template: `
    <h1>Log in</h1>
    <form (submit)="submit($event)">
      <label for="email">Email</label>
      <input
        id="email"
        type="email"
        autocomplete="email"
        required
        [value]="email()"
        (input)="email.set(inputValue($event))"
      />
      <button type="submit" [disabled]="submitting() || !email().trim()">Log in</button>
    </form>
    @if (errorMessage(); as message) {
      <p class="error" role="alert">{{ message }}</p>
    }
  `,
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly email = signal('');
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected submit(event: Event): void {
    event.preventDefault();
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
