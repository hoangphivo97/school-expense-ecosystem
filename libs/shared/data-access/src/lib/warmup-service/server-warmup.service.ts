import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SERVER_WARMUP_CONFIG, SKIP_APP_CHECK, SKIP_AUTH_HEADER, SKIP_GLOBAL_UI } from '@school-expense-ecosystem/shared/tokens';
import { Subscription, finalize, timeout } from 'rxjs';

export type ServerWarmupState = 'idle' | 'waking' | 'ready' | 'degraded';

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

  readonly state = this._state.asReadonly();
  readonly startedAt = this._startedAt.asReadonly();
  readonly isEnabled = this.config.enabled;

  constructor() {
    this.destroyRef.onDestroy(() => this.cancelActiveRequest());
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