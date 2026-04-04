import { Injectable, signal, computed, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs/operators';
import { Observable } from 'rxjs';

export interface TokenResponse {
  access_token: string;
  email: string;
}

const TOKEN_KEY = 'auth_token';
const EMAIL_KEY = 'auth_email';
const BASE_URL = 'http://localhost:8000';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private _token = signal<string | null>(
    this.isBrowser ? localStorage.getItem(TOKEN_KEY) : null
  );
  private _email = signal<string | null>(
    this.isBrowser ? localStorage.getItem(EMAIL_KEY) : null
  );

  readonly isLoggedIn = computed(() => !!this._token());
  readonly currentEmail = computed(() => this._email());
  readonly token = computed(() => this._token());

  register(email: string, password: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(`${BASE_URL}/auth/register`, { email, password }).pipe(
      tap(res => this._store(res))
    );
  }

  login(email: string, password: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(`${BASE_URL}/auth/login`, { email, password }).pipe(
      tap(res => this._store(res))
    );
  }

  logout(): void {
    if (this.isBrowser) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(EMAIL_KEY);
    }
    this._token.set(null);
    this._email.set(null);
  }

  private _store(res: TokenResponse): void {
    if (this.isBrowser) {
      localStorage.setItem(TOKEN_KEY, res.access_token);
      localStorage.setItem(EMAIL_KEY, res.email);
    }
    this._token.set(res.access_token);
    this._email.set(res.email);
  }
}
