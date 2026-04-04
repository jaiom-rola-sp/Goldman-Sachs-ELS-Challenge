import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, CommonModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  isRegister = signal(false);
  email = signal('');
  password = signal('');
  confirmPassword = signal('');
  errorMsg = signal('');
  loading = signal(false);

  toggleMode(): void {
    this.isRegister.update(v => !v);
    this.errorMsg.set('');
    this.password.set('');
    this.confirmPassword.set('');
  }

  submit(): void {
    this.errorMsg.set('');

    if (!this.email() || !this.password()) {
      this.errorMsg.set('Please fill in all fields.');
      return;
    }

    if (this.isRegister()) {
      if (this.password().length < 8) {
        this.errorMsg.set('Password must be at least 8 characters.');
        return;
      }
      if (this.password() !== this.confirmPassword()) {
        this.errorMsg.set('Passwords do not match.');
        return;
      }
      this.loading.set(true);
      this.auth.register(this.email(), this.password()).subscribe({
        next: () => this.router.navigate(['/']),
        error: (err) => {
          this.errorMsg.set(err?.error?.detail ?? 'Registration failed.');
          this.loading.set(false);
        }
      });
    } else {
      this.loading.set(true);
      this.auth.login(this.email(), this.password()).subscribe({
        next: () => this.router.navigate(['/']),
        error: (err) => {
          this.errorMsg.set(err?.error?.detail ?? 'Invalid email or password.');
          this.loading.set(false);
        }
      });
    }
  }
}
