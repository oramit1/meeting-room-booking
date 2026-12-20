import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button } from '../button/button';
import { ConfirmDialogService } from './confirm-dialog.service';
import { Dialog } from './dialog';

@Component({
  selector: 'app-confirm-dialog-host',
  imports: [Dialog, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './confirm-dialog-host.scss',
  template: `
    @if (confirmDialog.pending(); as request) {
      <app-dialog [title]="request.title" (closed)="confirmDialog.answer(false)">
        <p class="message">{{ request.message }}</p>
        <div class="actions">
          <app-button (click)="confirmDialog.answer(false)">{{ request.cancelLabel ?? 'Keep it' }}</app-button>
          <app-button [variant]="request.variant ?? 'primary'" (click)="confirmDialog.answer(true)">
            {{ request.confirmLabel }}
          </app-button>
        </div>
      </app-dialog>
    }
  `,
})
export class ConfirmDialogHost {
  protected readonly confirmDialog = inject(ConfirmDialogService);
}
