import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { AuthService } from '@school-expense-ecosystem/auth/data-access';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';

@Component({
  selector: 'lib-auth-session-control',
  imports: [MatTooltipModule, MatIconModule, TranslocoModule],
  templateUrl: './auth-session-control.component.html',
  styleUrl: './auth-session-control.component.scss',
  providers: [{ provide: TRANSLOCO_SCOPE, useValue: 'shared' }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthSessionControlComponent {
  protected readonly authStore = inject(AuthSignalStore);
  protected readonly authService = inject(AuthService);

  protected readonly isLoggingOut = signal(false);

  async onLogout(): Promise<void> {
    if (this.isLoggingOut()) return;

    this.isLoggingOut.set(true);
    try {
      await this.authService.signOut();
    } finally {
      this.isLoggingOut.set(false);
    }
  }
}
