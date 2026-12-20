import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { ConfirmDialogHost } from './shared/dialog/confirm-dialog-host';
import { Icon } from './shared/icons/icon';
import { ToastHost } from './shared/toast/toast-host';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, ToastHost, ConfirmDialogHost],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  protected readonly authService = inject(AuthService);
  protected readonly initial = computed(() => this.authService.currentUser()?.email.charAt(0).toUpperCase() ?? '');

  protected logout(): void {
    this.authService.clear();
    void this.router.navigate(['/login']);
  }
}
