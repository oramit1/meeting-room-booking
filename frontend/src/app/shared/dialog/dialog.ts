import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Icon } from '../icons/icon';

let nextDialogId = 0;

/**
 * Native modal <dialog>: the browser traps focus and makes the page inert. Esc and backdrop
 * clicks close it unless `locked` (e.g. while submitting). Focus returns to the trigger on close.
 * The dialog is open for as long as this component is rendered.
 */
@Component({
  selector: 'app-dialog',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dialog.scss',
  template: `
    <dialog
      #dialog
      class="dialog"
      [attr.aria-labelledby]="titleId"
      (cancel)="onCancel($event)"
    >
      <div class="panel">
        <header class="header">
          <h2 [id]="titleId">{{ title() }}</h2>
          <button type="button" class="close" aria-label="Close" [disabled]="locked()" (click)="requestClose()">
            <app-icon name="close" />
          </button>
        </header>
        <ng-content />
      </div>
    </dialog>
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  readonly locked = input(false);
  readonly closed = output<void>();

  protected readonly titleId = `dialog-title-${nextDialogId++}`;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly previouslyFocused = inject(DOCUMENT).activeElement as HTMLElement | null;

  constructor() {
    afterNextRender(() => {
      const element = this.dialog().nativeElement;
      // Backdrop clicks are a mouse shortcut; the keyboard equivalent is Esc (the cancel event).
      element.addEventListener('click', (event) => this.onBackdropClick(event));
      // jsdom (unit tests) has no showModal; the open attribute is enough there.
      if (typeof element.showModal === 'function') {
        element.showModal();
      } else {
        element.setAttribute('open', '');
      }
    });
  }

  requestClose(): void {
    if (this.locked()) {
      return;
    }
    const element = this.dialog().nativeElement;
    if (typeof element.close === 'function') {
      element.close();
    }
    this.previouslyFocused?.focus();
    this.closed.emit();
  }

  protected onCancel(event: Event): void {
    // Esc: handle it ourselves so `locked` is respected and focus is restored.
    event.preventDefault();
    this.requestClose();
  }

  private onBackdropClick(event: MouseEvent): void {
    // Clicks on the backdrop target the <dialog> itself; clicks inside hit the panel.
    if (event.target === this.dialog().nativeElement) {
      this.requestClose();
    }
  }
}
