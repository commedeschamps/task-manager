import { Component, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, Validators, FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideActivity, LucideArrowRight, LucideCalendarDays, LucideEye, LucideEyeOff,
  LucideLockKeyhole, LucideSettings, LucideSlidersHorizontal, LucideSparkles, LucideUserRound
} from '@lucide/angular';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';

type AuthMode = 'login' | 'register';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [
    ReactiveFormsModule, LucideActivity, LucideArrowRight, LucideCalendarDays, LucideEye,
    LucideEyeOff, LucideLockKeyhole, LucideSettings,
    LucideSlidersHorizontal, LucideSparkles, LucideUserRound
  ],
  templateUrl: './auth-page.component.html',
  styleUrl: './auth-page.component.scss'
})
export class AuthPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly mode = signal<AuthMode>('login');
  readonly loading = signal(false);
  readonly passwordVisible = signal(false);
  readonly serverError = signal<string | null>(this.auth.consumeAuthMessage());
  readonly submitLabel = computed(() => this.mode() === 'login' ? 'Войти' : 'Создать аккаунт');

  readonly form = this.fb.nonNullable.group({
    username: ['', [
      Validators.required,
      Validators.minLength(3),
      Validators.maxLength(32),
      Validators.pattern(/^[a-zA-Z0-9._-]+$/)
    ]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128), Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d).+$/)]]
  });

  switchMode(mode: AuthMode): void {
    if (this.loading()) return;
    this.mode.set(mode);
    this.serverError.set(null);
    this.form.markAsUntouched();
  }

  submit(): void {
    if (this.loading()) return;
    this.serverError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    const value = this.form.getRawValue();
    const request$ = this.mode() === 'login'
      ? this.auth.login({ username: value.username, password: value.password })
      : this.auth.register({ username: value.username, password: value.password });

    request$.pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: (error: { status?: number }) => this.serverError.set(this.errorMessage(error.status))
    });
  }

  usernameError(): string | null {
    const control = this.form.controls.username;
    if (!control.touched || !control.errors) return null;
    if (control.hasError('required')) return 'Введите имя пользователя.';
    if (control.hasError('minlength') || control.hasError('maxlength')) {
      return 'Имя пользователя должно быть от 3 до 32 символов.';
    }
    return 'Можно использовать только латинские буквы, цифры, точку, дефис и подчёркивание.';
  }

  passwordError(): string | null {
    const control = this.form.controls.password;
    if (!control.touched || !control.errors) return null;
    if (control.hasError('required')) return 'Введите пароль.';
    if (control.hasError('minlength')) return 'Пароль должен быть не короче 8 символов.';
    if (control.hasError('pattern')) return 'Пароль должен содержать буквы и цифры.';
    return 'Пароль слишком длинный.';
  }

  private errorMessage(status?: number): string {
    if (status === 401) return 'Неверное имя пользователя или пароль.';
    if (status === 409) return 'Пользователь с таким именем уже существует.';
    if (status === 429) return 'Слишком много попыток. Повторите позже.';
    return 'Не удалось выполнить запрос. Проверьте соединение и попробуйте снова.';
  }
}
