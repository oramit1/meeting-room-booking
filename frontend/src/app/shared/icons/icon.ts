import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'check-circle'
  | 'x-circle'
  | 'clock'
  | 'calendar'
  | 'alert'
  | 'info'
  | 'logout'
  | 'door'
  | 'refresh'
  | 'close';

/** Inline SVG icons (no icon library). Decorative: always paired with visible or accessible text. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './icon.scss',
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true" focusable="false">
      @switch (name()) {
        @case ('check-circle') {
          <circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" />
        }
        @case ('x-circle') {
          <circle cx="12" cy="12" r="9" /><path d="m15 9-6 6M9 9l6 6" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        }
        @case ('calendar') {
          <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" />
        }
        @case ('alert') {
          <path d="M12 3 2 21h20L12 3Z" /><path d="M12 10v4M12 17.5v.5" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" />
        }
        @case ('logout') {
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        }
        @case ('door') {
          <path d="M4 21h16M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M14 12v.5" />
        }
        @case ('refresh') {
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" />
        }
        @case ('close') {
          <path d="M18 6 6 18M6 6l12 12" />
        }
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
}
