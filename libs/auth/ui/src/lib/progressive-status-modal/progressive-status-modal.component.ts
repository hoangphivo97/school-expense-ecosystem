import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

// Kept extensible for the upcoming 'unavailable' state without changing callers
export type ProgressiveStatusState = 'loading' | 'success' | 'timeout';

const MESSAGE_FADE_MS = 220;

@Component({
  selector: 'lib-progressive-status-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './progressive-status-modal.component.html',
  styleUrl: './progressive-status-modal.component.scss',
  host: {
    '(document:keydown.escape)': 'dismissIfAllowed()',
  },
})
export class ProgressiveStatusModalComponent {
  readonly open = input<boolean>(false);
  readonly status = input<ProgressiveStatusState>('loading');
  // Optional context lines keep the modal reusable outside cold-start flows
  readonly title = input<string | null>(null);
  readonly description = input<string | null>(null);
  readonly message = input.required<string>();
  readonly elapsedText = input<string | null>(null);
  readonly retryLabel = input<string>('Retry');
  readonly closeLabel = input<string>('Close');

  readonly retry = output<void>();
  readonly dismiss = output<void>();

  readonly displayedMessage = signal<string>('');
  readonly isFading = signal<boolean>(false);

  constructor() {
    effect((onCleanup) => {
      const nextMessage = this.message();
      const isOpen = this.open();
      const isLoading = this.status() === 'loading';
      const currentDisplayed = untracked(() => this.displayedMessage());

      // Swap immediately when closed, terminal, initializing, or unchanged
      if (!isOpen || !isLoading || !currentDisplayed || nextMessage === currentDisplayed) {
        this.isFading.set(false);
        this.displayedMessage.set(nextMessage);
        return;
      }

      this.isFading.set(true);
      // Keep in sync with .status-message transition duration in SCSS
      const timer = setTimeout(() => {
        this.displayedMessage.set(nextMessage);
        this.isFading.set(false);
      }, MESSAGE_FADE_MS);

      onCleanup(() => clearTimeout(timer));
    });
  }

  dismissIfAllowed(): void {
    // Prevent accidental dismissal while an async request is still in flight
    if (this.open() && this.status() !== 'loading') {
      this.dismiss.emit();
    }
  }

  onBackdropClick(): void {
    // Prevent accidental dismissal while an authentication request is still in flight
    if (this.status() !== 'loading') {
      this.dismiss.emit();
    }
  }

  onEscapePressed(): void {
    if (this.open() && this.status() !== 'loading') {
      this.dismiss.emit();
    }
  }
}