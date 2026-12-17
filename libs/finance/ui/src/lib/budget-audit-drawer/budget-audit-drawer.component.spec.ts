import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BudgetAuditDrawerComponent } from './budget-audit-drawer.component';

describe('BudgetAuditDrawerComponent', () => {
  let component: BudgetAuditDrawerComponent;
  let fixture: ComponentFixture<BudgetAuditDrawerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BudgetAuditDrawerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetAuditDrawerComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
