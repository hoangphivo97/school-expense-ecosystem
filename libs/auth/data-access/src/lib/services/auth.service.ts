import { computed, inject, Injectable, signal, WritableSignal } from '@angular/core';
import {
  Auth,
  signInWithPopup,
  onAuthStateChanged,
  signInWithEmailAndPassword,
} from '@angular/fire/auth';
import { firstValueFrom, timeout } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { CompleteOnboardingPayload, LoginResponse, OnboardingResponse, RevertOnboardingResponse } from '@school-expense-ecosystem/auth/types';
import { AuthSignalStore, ServerWarmupService, WarmupModalState } from '@school-expense-ecosystem/shared/data-access';
import { API_BASE_URL, SERVER_WARMUP_CONFIG } from '@school-expense-ecosystem/shared/tokens';
import { GoogleAuthProvider } from 'firebase/auth';
import { UserBase } from '@school-expense-ecosystem/shared/types';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private auth = inject(Auth);
  private readonly baseUrl = inject(API_BASE_URL);
  private http = inject(HttpClient);
  private router = inject(Router);
  private authStore = inject(AuthSignalStore);
  private readonly serverWarmup = inject(ServerWarmupService);
  private readonly warmupModalState = inject(WarmupModalState);
  private readonly warmupConfig = inject(SERVER_WARMUP_CONFIG);

  private apiUrl = `${this.baseUrl}/api/auth`;

  readonly isAuthInitializing = signal<boolean>(true);
  readonly isLoggingInWithEmail = signal<boolean>(false);
  readonly isLoggingInWithGoogle = signal<boolean>(false);
  readonly isOnboardingSubmitting = signal<boolean>(false);
  readonly isRevertingToDraft = signal<boolean>(false);

  readonly isSystemLoading = computed(() =>
    this.isAuthInitializing() ||
    this.isLoggingInWithEmail() ||
    this.isLoggingInWithGoogle() ||
    this.isOnboardingSubmitting() ||
    this.isRevertingToDraft()
  );

  constructor() {
    onAuthStateChanged(this.auth, () => {
      this.isAuthInitializing.set(false);
    });
  }

  private postAuthWithTimeout<T>(endpoint: string, body: unknown): Promise<T> {
    const req$ = this.http.post<T>(endpoint, body);
    const stream$ = this.warmupConfig.enabled
      ? req$.pipe(timeout(this.warmupConfig.timeoutMs))
      : req$;
    return firstValueFrom(stream$);
  }

  async signInWithUserAccount(
    email: string,
    password: string,
    onRetry?: () => void
  ): Promise<LoginResponse> {
    this.isLoggingInWithEmail.set(true);
    try {
      const result = await signInWithEmailAndPassword(this.auth, email, password);
      const token = await result.user.getIdToken();

      return await this.warmupModalState.runWithWarmup(
        async () => {
          const res = await this.postAuthWithTimeout<LoginResponse>(
            `${this.apiUrl}/login`,
            { uid: result.user.uid, token }
          );
          this.serverWarmup.markReady();
          return res;
        },
        { variant: 'login', onRetry }
      );
    } finally {
      this.isLoggingInWithEmail.set(false);
    }
  }

  async signInWithGoogleAccount(onRetry?: () => void): Promise<unknown> {
    this.isLoggingInWithGoogle.set(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(this.auth, provider);
      const token = await result.user.getIdToken();

      return await this.warmupModalState.runWithWarmup(
        async () => {
          const res = await this.postAuthWithTimeout<unknown>(
            `${this.apiUrl}/google-login`,
            { uid: result.user.uid, token }
          );
          this.serverWarmup.markReady();
          return res;
        },
        { variant: 'login', onRetry }
      );
    } finally {
      this.isLoggingInWithGoogle.set(false);
    }
  }

  private async executeStateTransitionRequest<T extends LoginResponse>(
    loadingSignal: WritableSignal<boolean>,
    endpoint: string,
    body: unknown
  ): Promise<T> {
    loadingSignal.set(true);
    try {
      const response = await firstValueFrom(this.http.post<T>(endpoint, body));
      this.authStore.updateAuthState(response.token, response.user);
      return response;
    } finally {
      loadingSignal.set(false);
    }
  }

  completeOnboarding(onboardingData: CompleteOnboardingPayload): Promise<OnboardingResponse> {
    return this.executeStateTransitionRequest<OnboardingResponse>(
      this.isOnboardingSubmitting,
      `${this.apiUrl}/onboarding`,
      onboardingData
    );
  }

  revertOnboardingToDraft(): Promise<RevertOnboardingResponse> {
    return this.executeStateTransitionRequest<RevertOnboardingResponse>(
      this.isRevertingToDraft,
      `${this.apiUrl}/onboarding/revert`,
      {}
    );
  }

  async signOut() {
    try {
      await this.auth.signOut();
    } catch (error) {
      console.error('Backend sign-out failed:', error);
    } finally {
      this.authStore.updateAuthState(null, null);
      this.router.navigate(['/auth']);
    }
  }

  getFirebaseToken(forceRefresh = false) {
    const user = this.auth.currentUser;
    return user ? user.getIdToken(forceRefresh) : '';
  }

  async restoreOrRefreshSession(options?: {
    onRetry?: () => void;
  }): Promise<string | null> {
    await this.auth.authStateReady();
    const currentUser = this.auth.currentUser;

    if (!currentUser) {
      this.authStore.updateAuthState(null, null);
      return null;
    }

    const firebaseToken = await currentUser.getIdToken(true);
    const isGoogleUser = currentUser.providerData.some(
      (provider) => provider.providerId === 'google.com'
    );
    const endpoint = isGoogleUser
      ? `${this.apiUrl}/google-login`
      : `${this.apiUrl}/login`;

    const res = await this.warmupModalState.runWithWarmup(
      async () => {
        const response = await this.postAuthWithTimeout<{
          token?: string;
          accessToken?: string;
          user?: UserBase;
        }>(endpoint, { uid: currentUser.uid, token: firebaseToken });
        this.serverWarmup.markReady();
        return response;
      },
      { variant: 'session', onRetry: options?.onRetry }
    );

    const nestToken = res.token ?? res.accessToken ?? null;
    if (!nestToken) {
      this.authStore.updateAuthState(null, null);
      return null;
    }

    this.authStore.updateAuthState(nestToken, res.user);
    return nestToken;
  }
}