import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../icons/icon';

/** Free / Occupied. Conveyed by text and icon, never by color alone. */
@Component({
  selector: 'app-status-pill',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './status-pill.scss',
  template: `
    <span class="pill" [class.occupied]="occupied()">
      <app-icon [name]="occupied() ? 'x-circle' : 'check-circle'" />
      {{ occupied() ? 'Occupied' : 'Free' }}
    </span>
  `,
})
export class StatusPill {
  readonly occupied = input.required<boolean>();
}
