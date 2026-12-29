import { TestBed } from '@angular/core/testing';

import { WarmupModalState  } from './warmup-modal';

describe('WarmupModal', () => {
  let service: WarmupModalState;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(WarmupModalState);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
