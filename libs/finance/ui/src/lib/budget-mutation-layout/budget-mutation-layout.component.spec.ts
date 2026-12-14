import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BudgetMutationLayoutComponent } from './budget-mutation-layout.component';

describe('BudgetMutationLayoutComponent', () => {
  let component: BudgetMutationLayoutComponent;
  let fixture: ComponentFixture<BudgetMutationLayoutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BudgetMutationLayoutComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetMutationLayoutComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
