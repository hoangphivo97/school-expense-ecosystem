import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import {
  SERVER_WARMUP_CONFIG,
  SKIP_APP_CHECK,
  SKIP_AUTH_HEADER,
  SKIP_GLOBAL_UI,
} from '@school-expense-ecosystem/shared/tokens';
import { Subject, Subscription, TimeoutError, finalize, timeout } from 'rxjs';

export type ServerWarmupState = 'idle' | 'waking' | 'ready' | 'degraded';
// Kept extensible for the upcoming 'unavailable' state without changing callers
export type WarmupModalStatus = 'loading' | 'success' | 'timeout';
export type WarmupFlowVariant = 'login' | 'session';

export interface WarmupRunOptions {
  variant?: WarmupFlowVariant;
  onRetry?: () => void;
}

const WARMUP_MODAL_DELAY_MS = 700;
const WARMUP_SUCCESS_HOLD_MS = 260;
const STALE_READY_SIGNING_IN_MS = 3000;

@Injectable({ providedIn: 'root' })
export class ServerWarmupService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SERVER_WARMUP_CONFIG);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _state = signal<ServerWarmupState>('idle');
  private readonly _startedAt = signal<number | null>(null);
  private lastReadyAt: number | null = null;
  private inflight = false;
  private activeSub: Subscription | null = null;

  // Modal lifecycle state is kept separate from probe state so stale 'ready' never hides slow auth calls
  private readonly _modalOpen = signal<boolean>(false);
  private readonly _modalStatus = signal<WarmupModalStatus>('loading');
  private readonly _flowVariant = signal<WarmupFlowVariant>('login');
  private readonly _requestStartedAt = signal<number | null>(null);
  private readonly _nowMs = signal<number>(Date.now());
  private readonly _readySinceMs = signal<number | null>(null);

  // RxJS subjects emit synchronously during timers/app init without waiting for root effect flushing
  private readonly visibilitySubject = new Subject<boolean>();
  private readonly modalStatusSubject = new Subject<WarmupModalStatus>();

  private activeCount = 0;
  private cycleId = 0;
  private delayTimer: ReturnType<typeof setTimeout> | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private successCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveSuccessHold: (() => void) | null = null;
  private retryHandler: (() => void) | null = null;

  readonly state = this._state.asReadonly();
  readonly startedAt = this._startedAt.asReadonly();
  readonly isEnabled = this.config.enabled;

  readonly modalOpen = this._modalOpen.asReadonly();
  readonly modalStatus = this._modalStatus.asReadonly();
  readonly modalVisibility$ = this.visibilitySubject.asObservable();
  readonly modalStatusChange$ = this.modalStatusSubject.asObservable();

  readonly elapsedSeconds = computed(() => {
    const started = this._requestStartedAt();
    if (started === null || this._modalStatus() !== 'loading') {
      return 0;
    }
    return Math.max(0, Math.floor((this._nowMs() - started) / 1000));
  });

  readonly messageKey = computed(() => {
    const status = this._modalStatus();
    if (status === 'success') return 'warmup.ready';
    if (status === 'timeout') return 'warmup.timeout';

    const requestStartedAt = this._requestStartedAt();
    if (this._state() === 'ready') {
      const readySince = this._readySinceMs();
      const readyElapsedMs =
        readySince !== null ? Math.max(0, this._nowMs() - readySince) : 0;
      if (readyElapsedMs < STALE_READY_SIGNING_IN_MS) {
        return this._flowVariant() === 'session'
          ? 'warmup.verifyingSession'
          : 'warmup.signingIn';
      }
    }

    // Read _startedAt only while actively waking to ignore stale timestamps after degraded state
    const warmupStart = this._state() === 'waking' ? this._startedAt() : null;
    const originMs = warmupStart ?? requestStartedAt ?? this._nowMs();
    const ratio =
      Math.max(0, this._nowMs() - originMs) /
      Math.max(1, this.config.estimatedWarmupMs);

    if (ratio < 0.25) return 'warmup.starting';
    if (ratio < 0.6) return 'warmup.waiting';
    if (ratio < 1) return 'warmup.almostThere';
    return 'warmup.takingLonger';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.cancelActiveRequest();
      this.stopModalTimers();
      this.visibilitySubject.complete();
      this.modalStatusSubject.complete();
    });
  }

  // Fire a single non-blocking health ping when entering public entry screens
  warmUp(force = false): void {
    if (!this.config.enabled || !this.config.apiUrl || this.inflight) {
      return;
    }
    if (!force && this.isRecentlyReady()) {
      return;
    }

    this.inflight = true;
    this._startedAt.set(Date.now());
    this._state.set('waking');

    const context = new HttpContext()
      .set(SKIP_GLOBAL_UI, true)
      .set(SKIP_AUTH_HEADER, true)
      .set(SKIP_APP_CHECK, true);

    this.activeSub = this.http
      .get(this.buildHealthUrl(), { context, responseType: 'text' })
      .pipe(
        timeout(this.config.timeoutMs),
        finalize(() => {
          this.inflight = false;
          this.activeSub = null;
        }),
      )
      .subscribe({
        next: () => {
          this.lastReadyAt = Date.now();
          this._state.set('ready');
        },
        error: () => {
          this._state.set('degraded');
        },
      });

    if (this.activeSub.closed) {
      this.activeSub = null;
    }
  }

  // Sync state immediately if another request (e.g., login) succeeds before /api/health
  markReady(): void {
    this.cancelActiveRequest();
    this.lastReadyAt = Date.now();
    this._state.set('ready');
  }

  async runWithWarmup<T>(
    operation: () => Promise<T>,
    options?: WarmupRunOptions,
  ): Promise<T> {
    if (!this.isEnabled) {
      return operation();
    }

    const myCycleId = this.enterCycle(options);

    try {
      const result = await operation();
      await this.completeCycleSuccess(myCycleId);
      return result;
    } catch (err: unknown) {
      this.completeCycleError(myCycleId, err, options?.onRetry);
      throw err;
    }
  }

  triggerRetry(): void {
    const retry = this.retryHandler;
    this.dismissModal();
    // Force a fresh health ping immediately so wakeup runs in parallel with caller pre-checks
    this.warmUp(true);
    retry?.();
  }

  dismissModal(): void {
    this.stopModalTimers();
    this.activeCount = 0;
    this.cycleId += 1;
    this.retryHandler = null;
    this._requestStartedAt.set(null);
    this._readySinceMs.set(null);
    this.setModalStatus('loading');
    this.setModalOpen(false);
  }

  private enterCycle(options?: WarmupRunOptions): number {
    if (this.activeCount === 0) {
      this.cycleId += 1;
      this.stopModalTimers();
      // warmUp() already skips if inflight or recently ready, so expired 'ready' TTL also re-pings
      this.warmUp();

      const now = Date.now();
      this._flowVariant.set(options?.variant ?? 'login');
      this.retryHandler = options?.onRetry ?? null;
      this._requestStartedAt.set(now);
      this._nowMs.set(now);
      this._readySinceMs.set(this._state() === 'ready' ? now : null);
      this.setModalStatus('loading');
      this.setModalOpen(false);

      this.delayTimer = setTimeout(() => {
        this.delayTimer = null;
        this.setModalOpen(true);
      }, WARMUP_MODAL_DELAY_MS);

      this.tickInterval = setInterval(() => {
        const currentNow = Date.now();
        this._nowMs.set(currentNow);

        if (this._state() === 'ready') {
          if (this._readySinceMs() === null) {
            this._readySinceMs.set(currentNow);
          }
        } else {
          this._readySinceMs.set(null);
        }
      }, 1000);
    } else if (options?.onRetry && !this.retryHandler) {
      this.retryHandler = options.onRetry;
    }

    this.activeCount += 1;
    return this.cycleId;
  }

  private async completeCycleSuccess(myCycleId: number): Promise<void> {
    if (this.cycleId !== myCycleId) {
      return;
    }

    this.activeCount = Math.max(0, this.activeCount - 1);
    if (this.activeCount > 0) {
      return;
    }

    this.stopModalTimers();

    if (!this._modalOpen()) {
      this.dismissModal();
      return;
    }

    this.setModalStatus('success');
    await this.waitForSuccessHold();

    if (this.cycleId === myCycleId && this.activeCount === 0) {
      this.dismissModal();
    }
  }

  private completeCycleError(
    myCycleId: number,
    err: unknown,
    onRetry?: () => void,
  ): void {
    if (this.cycleId !== myCycleId) {
      return;
    }

    if (err instanceof TimeoutError) {
      this.stopModalTimers();
      this.activeCount = 0;
      this.cycleId += 1;
      this.retryHandler = onRetry ?? this.retryHandler;
      this.setModalStatus('timeout');
      this.setModalOpen(true);
      return;
    }

    this.activeCount = Math.max(0, this.activeCount - 1);
    if (this.activeCount === 0) {
      this.dismissModal();
    }
  }

  private setModalStatus(status: WarmupModalStatus): void {
    if (this._modalStatus() === status) {
      return;
    }
    this._modalStatus.set(status);
    this.modalStatusSubject.next(status);
  }

  private setModalOpen(open: boolean): void {
    if (this._modalOpen() === open) {
      return;
    }
    this._modalOpen.set(open);
    this.visibilitySubject.next(open);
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

  private stopModalTimers(): void {
    if (this.delayTimer !== null) {
      clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
    if (this.tickInterval !== null) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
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

  private isRecentlyReady(): boolean {
    if (this._state() !== 'ready' || this.lastReadyAt === null) {
      return false;
    }
    return Date.now() - this.lastReadyAt < this.config.readyTtlMs;
  }

  private buildHealthUrl(): string {
    const base = this.config.apiUrl.replace(/\/+$/, '');
    const path = this.config.healthPath.replace(/^\/+/, '');
    return `${base}/${path}`;
  }

  private cancelActiveRequest(): void {
    if (this.activeSub) {
      this.activeSub.unsubscribe();
      this.activeSub = null;
    }
  }
}