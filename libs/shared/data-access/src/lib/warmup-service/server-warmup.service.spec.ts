import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  SERVER_WARMUP_CONFIG,
  SKIP_APP_CHECK,
  SKIP_AUTH_HEADER,
  SKIP_GLOBAL_UI,
  ServerWarmupConfig,
} from '@school-expense-ecosystem/shared/tokens';
import { ServerWarmupService } from './server-warmup.service';

const BASE_CONFIG: ServerWarmupConfig = {
  enabled: true,
  apiUrl: 'https://school-expense-api-latest.onrender.com',
  healthPath: '/api/health',
  timeoutMs: 75_000,
  estimatedWarmupMs: 40_000,
  readyTtlMs: 10 * 60 * 1000,
};

describe('ServerWarmupService', () => {
  let httpMock: HttpTestingController | undefined;

  const setup = (
    overrides: Partial<ServerWarmupConfig> = {}
  ): { service: ServerWarmupService; controller: HttpTestingController } => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SERVER_WARMUP_CONFIG,
          useValue: {
            ...BASE_CONFIG,
            ...overrides,
          },
        },
      ],
    });

    const service = TestBed.inject(ServerWarmupService);
    const controller = TestBed.inject(HttpTestingController);
    httpMock = controller;

    return { service, controller };
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    httpMock?.verify();
    httpMock = undefined;
    TestBed.resetTestingModule();
    jest.useRealTimers();
  });

  it('should initialize with idle state and expose config enabled flag', () => {
    const { service } = setup({ enabled: true });

    expect(service.state()).toBe('idle');
    expect(service.startedAt()).toBeNull();
    expect(service.isEnabled).toBe(true);
  });

  it('should not send a health request when warmup is disabled', () => {
    const { service, controller } = setup({ enabled: false });

    service.warmUp();

    expect(service.isEnabled).toBe(false);
    expect(service.state()).toBe('idle');
    expect(service.startedAt()).toBeNull();
    controller.expectNone(`${BASE_CONFIG.apiUrl}/api/health`);
  });

  it('should not send a health request when apiUrl is empty', () => {
    const { service, controller } = setup({ apiUrl: '' });

    service.warmUp();

    expect(service.state()).toBe('idle');
    expect(service.startedAt()).toBeNull();
    controller.expectNone(() => true);
  });

  it('should normalize URL slashes and attach bypass HttpContext tokens', () => {
    const { service, controller } = setup({
      apiUrl: 'https://school-expense-api-latest.onrender.com///',
      healthPath: '///api/health',
    });

    const expectedStart = Date.now();
    service.warmUp();

    expect(service.state()).toBe('waking');
    expect(service.startedAt()).toBe(expectedStart);

    const req = controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`);
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('text');
    expect(req.request.context.get(SKIP_GLOBAL_UI)).toBe(true);
    expect(req.request.context.get(SKIP_AUTH_HEADER)).toBe(true);
    expect(req.request.context.get(SKIP_APP_CHECK)).toBe(true);

    req.flush('ok');
    expect(service.state()).toBe('ready');
  });

  it('should deduplicate concurrent warmUp calls while a request is in flight', () => {
    const { service, controller } = setup();

    service.warmUp();
    service.warmUp();
    service.warmUp(true);

    const req = controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`);
    req.flush('ok');

    expect(service.state()).toBe('ready');
  });

  it('should skip warmup within readyTtlMs, allow force=true, and re-run after TTL expires', () => {
    const { service, controller } = setup();

    service.warmUp();
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');

    // Within TTL: normal warmUp is skipped
    jest.advanceTimersByTime(BASE_CONFIG.readyTtlMs - 1);
    service.warmUp();
    controller.expectNone(`${BASE_CONFIG.apiUrl}/api/health`);

    // Forced warmUp bypasses TTL
    const forcedStart = Date.now();
    service.warmUp(true);
    expect(service.state()).toBe('waking');
    expect(service.startedAt()).toBe(forcedStart);
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');

    // After TTL expires from the latest ready timestamp: normal warmUp runs again
    jest.advanceTimersByTime(BASE_CONFIG.readyTtlMs);
    service.warmUp();
    expect(service.state()).toBe('waking');
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');
  });

  it('should mark state as degraded on HTTP error and allow retrying afterwards', () => {
    const { service, controller } = setup();

    service.warmUp();
    controller
      .expectOne(`${BASE_CONFIG.apiUrl}/api/health`)
      .flush('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });

    expect(service.state()).toBe('degraded');

    // Inflight guard must reset so subsequent warmup attempts proceed
    service.warmUp();
    expect(service.state()).toBe('waking');
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');
  });

  it('should mark state as degraded and cancel request when timeoutMs is exceeded', () => {
    const { service, controller } = setup();

    service.warmUp();
    const req = controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`);

    jest.advanceTimersByTime(BASE_CONFIG.timeoutMs);

    expect(req.cancelled).toBe(true);
    expect(service.state()).toBe('degraded');

    // Ensure retry works after timeout
    service.warmUp();
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');
  });

  it('should cancel in-flight request, mark state ready, and respect TTL on markReady()', () => {
    const { service, controller } = setup();

    service.warmUp();
    const req = controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`);

    service.markReady();

    expect(req.cancelled).toBe(true);
    expect(service.state()).toBe('ready');

    // Immediately calling warmUp respects the TTL refreshed by markReady()
    service.warmUp();
    controller.expectNone(`${BASE_CONFIG.apiUrl}/api/health`);

    // After TTL expires, inflight is confirmed cleared and warmUp fires again
    jest.advanceTimersByTime(BASE_CONFIG.readyTtlMs);
    service.warmUp();
    controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`).flush('ok');
    expect(service.state()).toBe('ready');
  });

  it('should cancel an in-flight request when the injector is destroyed', () => {
    const { service, controller } = setup();

    service.warmUp();
    const req = controller.expectOne(`${BASE_CONFIG.apiUrl}/api/health`);

    controller.verify();
    httpMock = undefined;
    TestBed.resetTestingModule();

    expect(req.cancelled).toBe(true);
  });
});