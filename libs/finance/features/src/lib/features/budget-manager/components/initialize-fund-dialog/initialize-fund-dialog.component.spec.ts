import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InitializeFundDialogComponent } from './initialize-fund-dialog.component';

describe('InitializeFundDialogComponent', () => {
  let component: InitializeFundDialogComponent;
  let fixture: ComponentFixture<InitializeFundDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InitializeFundDialogComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(InitializeFundDialogComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
