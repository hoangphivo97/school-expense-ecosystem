import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthSessionControlComponent } from './auth-session-control.component';

describe('AuthSessionControlComponent', () => {
  let component: AuthSessionControlComponent;
  let fixture: ComponentFixture<AuthSessionControlComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuthSessionControlComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthSessionControlComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
