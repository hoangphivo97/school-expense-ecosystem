import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LanguageSwitcherComponent, ReactWrapperComponent } from '@school-expense-ecosystem/shared/ui';
import { AuthSessionControlComponent } from '@school-expense-ecosystem/auth/ui';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';
import { AuthService } from '@school-expense-ecosystem/auth/data-access';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [RouterOutlet, LanguageSwitcherComponent, ReactWrapperComponent, AuthSessionControlComponent],
  templateUrl: './auth-layout.component.html',
  styleUrl: './auth-layout.component.scss',
})
export class AuthLayoutComponent {
  protected readonly authStore = inject(AuthSignalStore);
  private readonly authService = inject(AuthService);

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
