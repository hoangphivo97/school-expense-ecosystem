import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdjustFundDialogComponent } from './adjust-fund-dialog.component';

describe('AdjustFundDialogComponent', () => {
  let component: AdjustFundDialogComponent;
  let fixture: ComponentFixture<AdjustFundDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdjustFundDialogComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AdjustFundDialogComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
