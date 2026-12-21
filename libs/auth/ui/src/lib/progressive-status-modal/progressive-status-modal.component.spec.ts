import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProgressiveStatusModalComponent } from './progressive-status-modal.component';

describe('ProgressiveStatusModalComponent', () => {
  let component: ProgressiveStatusModalComponent;
  let fixture: ComponentFixture<ProgressiveStatusModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProgressiveStatusModalComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ProgressiveStatusModalComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
