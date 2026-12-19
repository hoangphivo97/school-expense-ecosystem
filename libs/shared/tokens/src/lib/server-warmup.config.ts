import { HttpContextToken } from '@angular/common/http';
import { EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';

export interface ServerWarmupConfig {
  enabled: boolean;
  apiUrl: string;
  healthPath: string;
  timeoutMs: number;
  estimatedWarmupMs: number;
  // Invalidate cached "ready" state after the host idle window
  readyTtlMs: number;
}

export const DEFAULT_SERVER_WARMUP_CONFIG: Omit<ServerWarmupConfig, 'enabled' | 'apiUrl'> = {
  healthPath: '/api/health',
  timeoutMs: 75_000,
  estimatedWarmupMs: 40_000,
  readyTtlMs: 10 * 60 * 1000,
};

export const SERVER_WARMUP_CONFIG = new InjectionToken<ServerWarmupConfig>('SERVER_WARMUP_CONFIG', {
  providedIn: 'root',
  factory: () => ({
    ...DEFAULT_SERVER_WARMUP_CONFIG,
    enabled: false,
    apiUrl: '',
  }),
});

// Bypass global loading spinner and error toast for background warm-up pings
export const SKIP_GLOBAL_UI = new HttpContextToken<boolean>(() => false);

// Bypass auth header injection so GET /api/health stays a simple CORS request (no preflight)
export const SKIP_AUTH_HEADER = new HttpContextToken<boolean>(() => false);

export const SKIP_APP_CHECK = new HttpContextToken<boolean>(() => false);

export function provideServerWarmup(
  config: Pick<ServerWarmupConfig, 'enabled' | 'apiUrl'> &
    Partial<Omit<ServerWarmupConfig, 'enabled' | 'apiUrl'>>,
): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: SERVER_WARMUP_CONFIG,
      useValue: {
        ...DEFAULT_SERVER_WARMUP_CONFIG,
        ...config,
      },
    },
  ]);
}