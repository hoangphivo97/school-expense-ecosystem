import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faEnvelope} from '@fortawesome/free-solid-svg-icons/faEnvelope';
import { faFileCircleXmark} from '@fortawesome/free-solid-svg-icons/faFileCircleXmark';
import { faUserSlash } from '@fortawesome/free-solid-svg-icons/faUserSlash';
import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons/faRightFromBracket';
import { UserStatus } from '@school-expense-ecosystem/shared/types';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '@school-expense-ecosystem/auth/data-access';

interface RestrictionNavigationState {
  status?: UserStatus;
  reason?: string;
}

@Component({
  selector: 'lib-rejected',
  imports: [FontAwesomeModule, TranslocoModule, MatButtonModule],
  templateUrl: './rejected.component.html',
  styleUrl: './rejected.component.scss',
  standalone: true,
  providers:[
    { provide: TRANSLOCO_SCOPE, useValue: 'auth' }
  ]
})
export class RejectedComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  readonly status = input<UserStatus | undefined>(undefined);
  readonly reason = input<string | undefined>(undefined);
  readonly embedded = input<boolean>(false);

  // Expose icon
  protected readonly faUserSlash = faUserSlash;
  protected readonly faFileCircleXmark = faFileCircleXmark;
  protected readonly faEnvelope = faEnvelope;
  protected readonly faRightFromBracket = faRightFromBracket;

  protected readonly restrictionData = computed<RestrictionNavigationState>(() => {
    const activeNav = this.router.currentNavigation()?.extras.state as RestrictionNavigationState | undefined;
    const persistentState = history.state as RestrictionNavigationState | undefined;

    return {
      status: this.status() ?? activeNav?.status ?? persistentState?.status,
      reason: this.reason() ?? activeNav?.reason ?? persistentState?.reason
    };
  });

  readonly userStatusEnum = UserStatus

  navigateToLogin(): void {
    void this.authService.signOut();
  }
}
