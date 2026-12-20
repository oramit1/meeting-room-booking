import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md';

/**
 * Wraps a native <button> so keyboard, form submit and disabled semantics stay native.
 * `loading` shows a spinner and disables the button; `danger` tints ghost/secondary buttons red.
 */
@Component({
  selector: 'app-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './button.scss',
  host: { '[class.full]': 'fullWidth()' },
  template: `
    <button
      [type]="type()"
      [class]="classes()"
      [disabled]="disabled() || loading()"
      [attr.aria-busy]="loading() || null"
      [attr.aria-label]="ariaLabel() || null"
    >
      @if (loading()) {
        <span class="spinner" aria-hidden="true"></span>
      }
      <ng-content />
    </button>
  `,
})
export class Button {
  readonly type = input<'button' | 'submit'>('button');
  readonly variant = input<ButtonVariant>('secondary');
  readonly size = input<ButtonSize>('md');
  readonly danger = input(false);
  readonly fullWidth = input(false);
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly ariaLabel = input<string>('');

  protected readonly classes = computed(() =>
    [
      'button',
      `button-${this.variant()}`,
      `button-${this.size()}`,
      this.danger() ? 'button-danger-tone' : '',
      this.fullWidth() ? 'button-full' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}
