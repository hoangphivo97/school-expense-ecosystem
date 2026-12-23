import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  SERVER_WARMUP_CONFIG,
  ServerWarmupConfig,
} from '@school-expense-ecosystem/shared/tokens';
import { TimeoutError } from 'rxjs';
import {
  ServerWarmupService,
  ServerWarmupState,
} from '../warmup-service/server-warmup.service';
import { WarmupModalState, WarmupModalStatus } from '../warmup-modal/warmup-modal';

const BASE_CONFIG: ServerWarmupConfig = {
  enabled: true,
  apiUrl: 'https://school-expense-api-latest.onrender.com',
  healthPath: '/api/health',
  timeoutMs: 75_000,
  estimatedWarmupMs: 40_000,
  readyTtlMs: 10 * 60 * 1000,
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

describe('WarmupModalState', () => {
  const setup = (options?: {
    enabled?: boolean;
    initialState?: ServerWarmupState;
    initialStartedAt?: number | null;
    estimatedWarmupMs?: number;
  }) => {
    const state = signal<ServerWarmupState>(options?.initialState ?? 'idle');
    const startedAt = signal<number | null>(options?.initialStartedAt ?? null);
    const warmUp = jest.fn();

    const serverWarmupMock: Pick<
      ServerWarmupService,
      'isEnabled' | 'state' | 'startedAt' | 'warmUp'
    > = {
      isEnabled: options?.enabled ?? true,
      state: state.asReadonly(),
      startedAt: startedAt.asReadonly(),
      warmUp,
    };

    TestBed.configureTestingModule({
      providers: [
        WarmupModalState,
        { provide: ServerWarmupService, useValue: serverWarmupMock },
        {
          provide: SERVER_WARMUP_CONFIG,
          useValue: {
            ...BASE_CONFIG,
            enabled: options?.enabled ?? true,
            estimatedWarmupMs:
              options?.estimatedWarmupMs ?? BASE_CONFIG.estimatedWarmupMs,
          },
        },
      ],
    });

    const service = TestBed.inject(WarmupModalState);
    return { service, state, startedAt, warmUp };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.useRealTimers();
  });

  it('should initialize with closed loading modal state', () => {
    const { service } = setup();

    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');
    expect(service.elapsedSeconds()).toBe(0);
    expect(service.messageKey()).toBe('warmup.starting');
  });

  it('should pass through without warmup or modal when disabled', async () => {
    const { service, warmUp } = setup({ enabled: false });
    const deferred = createDeferred<string>();

    const runPromise = service.runWithWarmup(() => deferred.promise);
    jest.advanceTimersByTime(1_000);

    expect(warmUp).not.toHaveBeenCalled();
    expect(service.modalOpen()).toBe(false);

    deferred.resolve('ok');
    expect(await runPromise).toBe('ok');

    await expect(
      service.runWithWarmup(() => Promise.reject(new TimeoutError())),
    ).rejects.toBeInstanceOf(TimeoutError);

    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');
  });

  it('should resolve fast requests (< 700ms) without opening modal or holding', async () => {
    const { service, warmUp } = setup();
    const visibilityEvents: boolean[] = [];
    service.modalVisibility$.subscribe((open) => visibilityEvents.push(open));

    const deferred = createDeferred<string>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    expect(warmUp).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(699);
    expect(service.modalOpen()).toBe(false);

    deferred.resolve('fast');
    expect(await runPromise).toBe('fast');

    jest.advanceTimersByTime(1_000);
    expect(service.modalOpen()).toBe(false);
    expect(visibilityEvents).toEqual([]);
  });

  it('should open after 700ms, update elapsedSeconds, hold success for 260ms, then close', async () => {
    const { service } = setup();
    const visibilityEvents: boolean[] = [];
    const statusEvents: WarmupModalStatus[] = [];
    service.modalVisibility$.subscribe((open) => visibilityEvents.push(open));
    service.modalStatusChange$.subscribe((status) => statusEvents.push(status));

    const deferred = createDeferred<string>();
    const runPromise = service.runWithWarmup(() => deferred.promise);
    let settled = false;
    runPromise.then(() => {
      settled = true;
    });

    jest.advanceTimersByTime(699);
    expect(service.modalOpen()).toBe(false);

    jest.advanceTimersByTime(1);
    expect(service.modalOpen()).toBe(true);
    expect(service.elapsedSeconds()).toBe(0);

    jest.advanceTimersByTime(300);
    expect(service.elapsedSeconds()).toBe(1);

    jest.advanceTimersByTime(2_000);
    expect(service.elapsedSeconds()).toBe(3);

    deferred.resolve('slow');
    await flushMicrotasks();

    expect(settled).toBe(false);
    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('success');
    expect(service.messageKey()).toBe('warmup.ready');
    expect(service.elapsedSeconds()).toBe(0);

    jest.advanceTimersByTime(259);
    await flushMicrotasks();
    expect(settled).toBe(false);
    expect(service.modalOpen()).toBe(true);

    jest.advanceTimersByTime(1);
    expect(await runPromise).toBe('slow');
    expect(settled).toBe(true);
    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');
    expect(visibilityEvents).toEqual([true, false]);
    expect(statusEvents).toEqual(['success', 'loading']);
  });

  it('should step through progressive message keys across estimatedWarmupMs', async () => {
    const { service } = setup({
      initialState: 'waking',
      initialStartedAt: Date.now(),
    });
    const deferred = createDeferred<void>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    expect(service.messageKey()).toBe('warmup.starting');

    jest.advanceTimersByTime(9_000);
    expect(service.messageKey()).toBe('warmup.starting');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.waiting');

    jest.advanceTimersByTime(13_000);
    expect(service.messageKey()).toBe('warmup.waiting');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.almostThere');

    jest.advanceTimersByTime(15_000);
    expect(service.messageKey()).toBe('warmup.almostThere');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.takingLonger');

    service.dismissModal();
    deferred.resolve();
    await runPromise;
  });

  it('should use startedAt() while waking and ignore stale timestamp once degraded', async () => {
    const { service, state } = setup({
      initialState: 'waking',
      initialStartedAt: Date.now() - 25_000,
    });
    const deferred = createDeferred<void>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    // 25s / 40s = 0.625 -> almostThere
    expect(service.messageKey()).toBe('warmup.almostThere');

    // Once degraded, messageKey falls back to requestStartedAt instead of stale startedAt()
    state.set('degraded');
    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.starting');

    service.dismissModal();
    deferred.resolve();
    await runPromise;
  });

  it('should show signingIn for login variant while ready and fall back after 3000ms', async () => {
    const { service } = setup({ initialState: 'ready' });
    const deferred = createDeferred<void>();
    const runPromise = service.runWithWarmup(() => deferred.promise, {
      variant: 'login',
    });

    expect(service.messageKey()).toBe('warmup.signingIn');

    jest.advanceTimersByTime(2_000);
    expect(service.messageKey()).toBe('warmup.signingIn');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.starting');

    service.dismissModal();
    deferred.resolve();
    await runPromise;
  });

  it('should show verifyingSession for session variant while ready and fall back after 3000ms', async () => {
    const { service } = setup({ initialState: 'ready' });
    const deferred = createDeferred<void>();
    const runPromise = service.runWithWarmup(() => deferred.promise, {
      variant: 'session',
    });

    expect(service.messageKey()).toBe('warmup.verifyingSession');

    jest.advanceTimersByTime(2_000);
    expect(service.messageKey()).toBe('warmup.verifyingSession');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.starting');

    service.dismissModal();
    deferred.resolve();
    await runPromise;
  });

  it('should start ready grace window when state transitions to ready mid-flight and reset on non-ready', async () => {
    const { service, state } = setup({
      initialState: 'waking',
      initialStartedAt: Date.now(),
    });
    const deferred = createDeferred<void>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    jest.advanceTimersByTime(11_000);
    expect(service.messageKey()).toBe('warmup.waiting');

    state.set('ready');
    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.signingIn');

    jest.advanceTimersByTime(2_000);
    expect(service.messageKey()).toBe('warmup.signingIn');

    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.waiting');

    // Leaving ready clears readySinceMs so a later transition gets a fresh grace window
    state.set('degraded');
    jest.advanceTimersByTime(1_000);

    state.set('ready');
    jest.advanceTimersByTime(1_000);
    expect(service.messageKey()).toBe('warmup.signingIn');

    service.dismissModal();
    deferred.resolve();
    await runPromise;
  });

  it('should open immediately in timeout status on TimeoutError and run triggerRetry once', async () => {
    const { service, warmUp } = setup();
    const onRetry = jest.fn();
    const deferred = createDeferred<never>();
    const runPromise = service.runWithWarmup(() => deferred.promise, { onRetry });

    jest.advanceTimersByTime(100);
    const timeoutErr = new TimeoutError();
    deferred.reject(timeoutErr);

    await expect(runPromise).rejects.toBe(timeoutErr);

    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('timeout');
    expect(service.messageKey()).toBe('warmup.timeout');
    expect(service.elapsedSeconds()).toBe(0);

    warmUp.mockClear();
    service.triggerRetry();

    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');
    expect(warmUp).toHaveBeenCalledWith(true);
    expect(onRetry).toHaveBeenCalledTimes(1);

    // Calling retry again does not replay a cleared handler
    service.triggerRetry();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('should close immediately and rethrow on non-timeout errors', async () => {
    const { service } = setup();
    const deferred = createDeferred<never>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    jest.advanceTimersByTime(700);
    expect(service.modalOpen()).toBe(true);

    const err = new Error('Unauthorized');
    deferred.reject(err);

    await expect(runPromise).rejects.toBe(err);
    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');

    jest.advanceTimersByTime(1_000);
    expect(service.modalOpen()).toBe(false);
  });

  it('should keep modal open until all concurrent requests finish', async () => {
    const { service, warmUp } = setup();
    const first = createDeferred<string>();
    const second = createDeferred<string>();

    const p1 = service.runWithWarmup(() => first.promise);
    const p2 = service.runWithWarmup(() => second.promise);

    expect(warmUp).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(700);
    expect(service.modalOpen()).toBe(true);

    first.resolve('one');
    expect(await p1).toBe('one');
    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('loading');

    second.resolve('two');
    await flushMicrotasks();
    expect(service.modalStatus()).toBe('success');

    jest.advanceTimersByTime(260);
    expect(await p2).toBe('two');
    expect(service.modalOpen()).toBe(false);
  });

  it('should keep modal open when one concurrent request fails with a non-timeout error', async () => {
    const { service } = setup();
    const first = createDeferred<never>();
    const second = createDeferred<string>();

    const p1 = service.runWithWarmup(() => first.promise);
    const p2 = service.runWithWarmup(() => second.promise);

    jest.advanceTimersByTime(700);
    expect(service.modalOpen()).toBe(true);

    first.reject(new Error('Request failed'));
    await expect(p1).rejects.toThrow('Request failed');
    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('loading');

    second.resolve('ok');
    await flushMicrotasks();
    expect(service.modalStatus()).toBe('success');

    jest.advanceTimersByTime(260);
    expect(await p2).toBe('ok');
    expect(service.modalOpen()).toBe(false);
  });

  it('should preserve timeout state and fallback retry handler when another concurrent request settles later', async () => {
    const { service } = setup();
    const first = createDeferred<never>();
    const second = createDeferred<string>();
    const retryFallback = jest.fn();

    const p1 = service.runWithWarmup(() => first.promise);
    const p2 = service.runWithWarmup(() => second.promise, {
      onRetry: retryFallback,
    });

    first.reject(new TimeoutError());
    await expect(p1).rejects.toBeInstanceOf(TimeoutError);

    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('timeout');

    // Stale cycle resolution must not dismiss the timeout dialog
    second.resolve('late');
    expect(await p2).toBe('late');
    expect(service.modalOpen()).toBe(true);
    expect(service.modalStatus()).toBe('timeout');

    service.triggerRetry();
    expect(retryFallback).toHaveBeenCalledTimes(1);
  });

  it('should resolve pending success hold immediately when dismissModal() is called', async () => {
    const { service } = setup();
    const deferred = createDeferred<string>();
    const runPromise = service.runWithWarmup(() => deferred.promise);

    jest.advanceTimersByTime(700);
    expect(service.modalOpen()).toBe(true);

    deferred.resolve('ok');
    await flushMicrotasks();
    expect(service.modalStatus()).toBe('success');

    service.dismissModal();
    expect(await runPromise).toBe('ok');
    expect(service.modalOpen()).toBe(false);
    expect(service.modalStatus()).toBe('loading');
  });

  it('should avoid duplicate emissions and clean up timers and subjects on destroy', () => {
    const { service } = setup();
    const visibilityEvents: boolean[] = [];
    const statusEvents: WarmupModalStatus[] = [];
    let visibilityCompleted = false;
    let statusCompleted = false;

    service.modalVisibility$.subscribe({
      next: (open) => visibilityEvents.push(open),
      complete: () => {
        visibilityCompleted = true;
      },
    });
    service.modalStatusChange$.subscribe({
      next: (status) => statusEvents.push(status),
      complete: () => {
        statusCompleted = true;
      },
    });

    // Redundant dismiss while already closed/loading should be ignored
    service.dismissModal();
    expect(visibilityEvents).toEqual([]);
    expect(statusEvents).toEqual([]);

    void service.runWithWarmup(() => createDeferred<void>().promise);
    TestBed.resetTestingModule();

    expect(visibilityCompleted).toBe(true);
    expect(statusCompleted).toBe(true);

    jest.advanceTimersByTime(1_000);
    expect(visibilityEvents).toEqual([]);
  });
});