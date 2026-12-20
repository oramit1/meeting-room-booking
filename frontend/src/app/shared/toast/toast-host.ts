import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Icon, IconName } from '../icons/icon';
import { ToastKind, ToastService } from './toast.service';

const ICONS: Record<ToastKind, IconName> = { success: 'check-circle', error: 'alert', info: 'info' };

@Component({
  selector: 'app-toast-host',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './toast-host.scss',
  template: `
    <div class="stack" role="status" aria-live="polite">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast-' + toast.kind">
          <app-icon [name]="icons[toast.kind]" />
          <span class="message">{{ toast.message }}</span>
          <button type="button" class="dismiss" aria-label="Dismiss notification" (click)="toastService.dismiss(toast.id)">
            <app-icon name="close" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHost {
  protected readonly toastService = inject(ToastService);
  protected readonly icons = ICONS;
}
