import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon, IconName } from '../icons/icon';

/** Icon, title, a one-line hint and an optional projected action. */
@Component({
  selector: 'app-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './empty-state.scss',
  template: `
    <div class="icon-circle"><app-icon [name]="icon()" /></div>
    <p class="title">{{ title() }}</p>
    @if (hint()) {
      <p class="hint">{{ hint() }}</p>
    }
    <ng-content />
  `,
})
export class EmptyState {
  readonly icon = input<IconName>('calendar');
  readonly title = input.required<string>();
  readonly hint = input('');
}
