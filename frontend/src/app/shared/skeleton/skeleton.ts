import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A loading placeholder block; compose several to mirror the final layout. */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './skeleton.scss',
  template: '',
  host: {
    'aria-hidden': 'true',
    '[class]': "'skeleton width-' + width() + ' height-' + height()",
  },
})
export class Skeleton {
  readonly width = input<'full' | 'half' | 'third'>('full');
  readonly height = input<'text' | 'pill' | 'bar' | 'button'>('text');
}
