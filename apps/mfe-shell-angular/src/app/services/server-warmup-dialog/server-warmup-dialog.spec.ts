import { TestBed } from '@angular/core/testing';

import { ServerWarmupDialog } from './server-warmup-dialog';

describe('ServerWarmupDialog', () => {
  let service: ServerWarmupDialog;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ServerWarmupDialog);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
