import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

// Kept extensible for the upcoming 'unavailable' state without changing callers
export type ProgressiveStatusState = 'loading' | 'success' | 'timeout';

@Component({
  selector: 'lib-progressive-status-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './progressive-status-modal.component.html',
  styleUrl: './progressive-status-modal.component.scss',
  host: {
    '(document:keydown.escape)': 'onEscapePressed()',
  },
})
export class ProgressiveStatusModalComponent {
  readonly open = input<boolean>(false);
  readonly status = input<ProgressiveStatusState>('loading');
  readonly message = input.required<string>();
  readonly elapsedText = input<string | null>(null);
  readonly retryLabel = input<string>('Retry');
  readonly closeLabel = input<string>('Close');

  readonly retry = output<void>();
  readonly dismiss = output<void>();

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