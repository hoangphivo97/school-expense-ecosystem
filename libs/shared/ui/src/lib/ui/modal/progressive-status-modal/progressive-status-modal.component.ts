import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

// Kept extensible for the upcoming 'unavailable' state without changing callers
export type ProgressiveStatusState = 'loading' | 'success' | 'timeout';

export interface ProgressiveStatusDialogData {
  readonly status: Signal<ProgressiveStatusState>;
  readonly title: Signal<string | null>;
  readonly description: Signal<string | null>;
  readonly message: Signal<string>;
  readonly elapsedText: Signal<string | null>;
  readonly retryLabel: Signal<string>;
  readonly closeLabel: Signal<string>;
  readonly onRetry: () => void;
  readonly onClose: () => void;
}

const MESSAGE_FADE_MS = 220;

@Component({
  selector: 'lib-progressive-status-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './progressive-status-modal.component.html',
  styleUrl: './progressive-status-modal.component.scss',
})
export class ProgressiveStatusModalComponent {
  readonly data = inject<ProgressiveStatusDialogData>(MAT_DIALOG_DATA);

  readonly displayedMessage = signal<string>('');
  readonly isFading = signal<boolean>(false);

  constructor() {
    effect((onCleanup) => {
      const nextMessage = this.data.message();
      const isLoading = this.data.status() === 'loading';
      const currentDisplayed = untracked(() => this.displayedMessage());

      // Swap immediately when initializing, terminal, or unchanged so terminal text stays crisp
      if (!isLoading || !currentDisplayed || nextMessage === currentDisplayed) {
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
}