import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@school-expense-ecosystem/auth/data-access';
import { LoginResponse } from '@school-expense-ecosystem/auth/types';
import { DemoAccount, Role, UserBase, UserStatus, UserType } from '@school-expense-ecosystem/shared/types';
import { ErrorModalService, FormErrorSignalPipe } from '@school-expense-ecosystem/shared/ui';
import { MatCardModule } from '@angular/material/card';
import { MatError, MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faGoogle } from '@fortawesome/free-brands-svg-icons/faGoogle';
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons/faArrowLeft';
import { faArrowRight } from '@fortawesome/free-solid-svg-icons/faArrowRight';
import { faShieldHalved } from '@fortawesome/free-solid-svg-icons/faShieldHalved';
import { MatSelectModule } from '@angular/material/select';
import { AuthSignalStore, ServerWarmupService } from '@school-expense-ecosystem/shared/data-access';
import { DemoAccountArr } from '@school-expense-ecosystem/shared/constants';
import { MatInputModule } from '@angular/material/input';
import { email, form, FormField, required, submit } from '@angular/forms/signals';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { LoginCaseStudyComponent, ProgressiveStatusState, ProgressiveStatusModalComponent } from '@school-expense-ecosystem/auth/ui';
import { SERVER_WARMUP_CONFIG } from '@school-expense-ecosystem/shared/tokens';
import { TimeoutError } from 'rxjs';

export interface DemoAccountViewModel extends DemoAccount {
  translationKey: string;
}

const WARMUP_MODAL_DELAY_MS = 700;
const WARMUP_SUCCESS_HOLD_MS = 260;
const STALE_READY_SIGNING_IN_MS = 3000;

@Component({
  selector: 'lib-login',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    MatError,
    MatProgressSpinner,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    FontAwesomeModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    FormField,
    FormErrorSignalPipe,
    TranslocoModule,
    LoginCaseStudyComponent,
    ProgressiveStatusModalComponent
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
  providers: [
    { provide: TRANSLOCO_SCOPE, useValue: 'auth' },
  ],
})
export class LoginComponent implements OnInit {
  private readonly router = inject(Router);
  protected readonly authService = inject(AuthService);
  private readonly authStore = inject(AuthSignalStore);
  private readonly errorModalService = inject(ErrorModalService);
  private readonly serverWarmup = inject(ServerWarmupService);
  private readonly warmupConfig = inject(SERVER_WARMUP_CONFIG);
  private readonly destroyRef = inject(DestroyRef);

  readonly warmupModalOpen = signal<boolean>(false);
  readonly warmupModalStatus = signal<ProgressiveStatusState>('loading');
  private readonly loginStartedAt = signal<number | null>(null);
  private readonly nowMs = signal<number>(Date.now());
  private readonly readySinceMs = signal<number | null>(null);

  private warmupDelayTimer: ReturnType<typeof setTimeout> | null = null;
  private warmupTickInterval: ReturnType<typeof setInterval> | null = null;
  private successCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveSuccessHold: (() => void) | null = null;
  private lastLoginTrigger: (() => void) | null = null;
  private isDestroyed = false;

  readonly faGoogle = faGoogle;
  readonly faArrowLeft = faArrowLeft;
  readonly faArrowRight = faArrowRight;
  readonly faShieldHalved = faShieldHalved;

  readonly isAdminMode = signal<boolean>(false);
  readonly hidePassword = signal<boolean>(true);

  readonly demoAccounts: DemoAccountViewModel[] = DemoAccountArr.map((acc) => {
    let key = 'sysadmin';
    if (acc.role === Role.LEVEL_1_FINANCE) {
      key = 'finance';
    } else if (acc.role === Role.LEVEL_2_DEAN) {
      key = 'dean';
    } else if (acc.role === Role.LEVEL_3_USER) {
      key = acc.userType === UserType.STUDENT ? 'student' : 'teacher';
    }

    return {
      ...acc,
      translationKey: key,
    };
  });

  readonly selectedAccount = computed<DemoAccountViewModel | null>(() => {
    const currentEmail = this.adminModel().email.trim().toLowerCase();
    if (!currentEmail) return null;
    return this.demoAccounts.find((acc) => acc.email.toLowerCase() === currentEmail) ?? null;
  });

  protected readonly adminModel = signal({
    email: '',
    password: '',
  });

  protected readonly adminLoginForm = form(this.adminModel, (s) => {
    required(s.email);
    email(s.email);
    required(s.password);
  });

  readonly warmupElapsedSeconds = computed(() => {
    const started = this.loginStartedAt();
    if (started === null || this.warmupModalStatus() !== 'loading') {
      return 0;
    }
    return Math.max(0, Math.floor((this.nowMs() - started) / 1000));
  });

  readonly warmupMessageKey = computed(() => {
    const status = this.warmupModalStatus();
    if (status === 'success') return 'auth.warmup.ready';
    if (status === 'timeout') return 'auth.warmup.timeout';

    const loginStartedAt = this.loginStartedAt();
    if (this.serverWarmup.state() === 'ready') {
      const readySince = this.readySinceMs();
      const readyElapsedMs =
        readySince !== null ? Math.max(0, this.nowMs() - readySince) : 0;
      if (readyElapsedMs < STALE_READY_SIGNING_IN_MS) {
        return 'auth.warmup.signingIn';
      }
    }

    // Read ServerWarmupService.startedAt only while actively waking to ignore stale timestamps after degraded state
    const warmupStart =
      this.serverWarmup.state() === 'waking' ? this.serverWarmup.startedAt() : null;
    const originMs = warmupStart ?? loginStartedAt ?? this.nowMs();
    const ratio =
      Math.max(0, this.nowMs() - originMs) /
      Math.max(1, this.warmupConfig.estimatedWarmupMs);

    if (ratio < 0.25) return 'auth.warmup.starting';
    if (ratio < 0.6) return 'auth.warmup.waiting';
    if (ratio < 1) return 'auth.warmup.almostThere';
    return 'auth.warmup.takingLonger';
  });

  ngOnInit(): void {
    this.serverWarmup.warmUp();
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.stopWarmupTimers();
    });
  }

  /** Toggles between institutional Google SSO and Evaluator Role Sandbox mode. */
  toggleAdminMode(status: boolean): void {
    this.isAdminMode.set(status);
    this.hidePassword.set(true);
    if (!status) {
      this.adminModel.set({ email: '', password: '' });
      this.adminLoginForm().reset();
    }
  }

  onRoleSelectionChanged(account: DemoAccountViewModel | null): void {
    if (account) {
      this.adminModel.set({
        email: account.email,
        password: account.password,
      });
    } else {
      this.adminModel.set({ email: '', password: '' });
      this.adminLoginForm().reset();
    }
  }

  /** Navigates to the public architectural showcase page. */
  navigateToOverview(): void {
    this.router.navigate(['/overview']);
  }

  /** Executes Google Workspace OAuth authentication flow. */
  async onGoogleLoginTriggered(): Promise<void> {
    if (this.authService.isSystemLoading()) return;
    this.lastLoginTrigger = () => void this.onGoogleLoginTriggered();

    try {
      const res = (await this.authService.signInWithGoogleAccount(() =>
        this.startWarmupModalTracking()
      )) as LoginResponse;
      await this.handleLoginSuccess(res);
    } catch (err: unknown) {
      if (this.handleLoginError(err)) return;
      console.warn('Google OAuth authentication flow intercepted:', err);

      if (this.isAuthRejection(err)) {
        return;
      }

      this.errorModalService.openErrorModal(err);
    }
  }

  /** Submits sandbox or administrative email/password credentials. */
  onAdminLoginSubmitted(): void {
    if (this.authService.isSystemLoading()) return;
    this.lastLoginTrigger = () => this.onAdminLoginSubmitted();

    submit(this.adminLoginForm, async () => {
      const { email, password } = this.adminModel();

      try {
        const res = await this.authService.signInWithUserAccount(email, password, () =>
          this.startWarmupModalTracking()
        );
        await this.handleLoginSuccess(res);
      } catch (err: unknown) {
        if (this.handleLoginError(err)) return;
        console.warn('Admin credential authentication flow intercepted:', err);

        if (this.isAuthRejection(err)) {
          return;
        }

        this.errorModalService.openErrorModal(err);
      }
    });
  }

  onWarmupRetry(): void {
    this.closeWarmupModal();
    if (this.serverWarmup.state() === 'degraded' || this.serverWarmup.state() === 'idle') {
      this.serverWarmup.warmUp(true);
    }
    this.lastLoginTrigger?.();
  }

  closeWarmupModal(): void {
    this.stopWarmupTimers();
    this.warmupModalOpen.set(false);
    this.warmupModalStatus.set('loading');
    this.loginStartedAt.set(null);
    this.readySinceMs.set(null);
  }
  private startWarmupModalTracking(): void {
    if (!this.serverWarmup.isEnabled) {
      return;
    }

    this.stopWarmupTimers();
    const now = Date.now();
    this.loginStartedAt.set(now);
    this.nowMs.set(now);
    this.readySinceMs.set(this.serverWarmup.state() === 'ready' ? now : null);
    this.warmupModalStatus.set('loading');
    this.warmupModalOpen.set(false);

    this.warmupDelayTimer = setTimeout(() => {
      this.warmupDelayTimer = null;
      this.warmupModalOpen.set(true);
    }, WARMUP_MODAL_DELAY_MS);

    this.warmupTickInterval = setInterval(() => {
      const currentNow = Date.now();
      this.nowMs.set(currentNow);

      if (this.serverWarmup.state() === 'ready') {
        if (this.readySinceMs() === null) {
          this.readySinceMs.set(currentNow);
        }
      } else {
        this.readySinceMs.set(null);
      }
    }, 1000);
  }

  private async handleLoginSuccess(res: LoginResponse): Promise<void> {
    this.stopWarmupTimers();

    if (this.warmupModalOpen()) {
      this.warmupModalStatus.set('success');
      await this.waitForSuccessHold();
      if (this.isDestroyed) return;
      this.closeWarmupModal();
    }

    this.updateTokenAndReRoute(res.token, res.user);
  }

  private handleLoginError(err: unknown): boolean {
    this.stopWarmupTimers();

    if (err instanceof TimeoutError) {
      this.warmupModalOpen.set(true);
      this.warmupModalStatus.set('timeout');
      return true;
    }

    this.closeWarmupModal();
    return false;
  }

  private waitForSuccessHold(): Promise<void> {
    return new Promise((resolve) => {
      this.resolveSuccessHold = resolve;
      this.successCloseTimer = setTimeout(() => {
        this.successCloseTimer = null;
        this.resolveSuccessHold = null;
        resolve();
      }, WARMUP_SUCCESS_HOLD_MS);
    });
  }

  private stopWarmupTimers(): void {
    if (this.warmupDelayTimer !== null) {
      clearTimeout(this.warmupDelayTimer);
      this.warmupDelayTimer = null;
    }
    if (this.warmupTickInterval !== null) {
      clearInterval(this.warmupTickInterval);
      this.warmupTickInterval = null;
    }
    if (this.successCloseTimer !== null) {
      clearTimeout(this.successCloseTimer);
      this.successCloseTimer = null;
    }
    if (this.resolveSuccessHold) {
      const resolve = this.resolveSuccessHold;
      this.resolveSuccessHold = null;
      resolve();
    }
  }

  private isAuthRejection(err: unknown): boolean {
    if (typeof err !== 'object' || err === null || !('status' in err)) {
      return false;
    }
    const status = (err as { status?: unknown }).status;
    return status === 401 || status === 403;
  }

  /** Persists session state and routes users according to their account lifecycle status. */
  updateTokenAndReRoute(token: string, user: UserBase): void {
    this.authStore.updateAuthState(token, user);

    if (!user) {
      this.router.navigate(['/auth']);
      return;
    }

    if (user.status === UserStatus.ONBOARDING || user.status === UserStatus.DRAFT) {
      this.router.navigate(['/auth/onboarding']);
    } else if (user.status === UserStatus.PENDING) {
      this.router.navigate(['/auth/waiting-approval']);
    } else if (user.status === UserStatus.ACTIVE) {
      this.router.navigate(['/dashboard']);
    } else {
      this.router.navigate(['/auth']);
    }
  }
}