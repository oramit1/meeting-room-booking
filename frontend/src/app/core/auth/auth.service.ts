import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, LoginResponse } from '../api/api.models';

const STORAGE_KEY = 'meeting-rooms.auth';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = signal<LoginResponse | null>(readStoredSession());

  readonly currentUser = computed<AuthUser | null>(() => this.session()?.user ?? null);
  readonly token = computed<string | null>(() => this.session()?.token ?? null);
  readonly isLoggedIn = computed(() => this.session() !== null);

  login(email: string): Observable<AuthUser> {
    return this.http.post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email }).pipe(
      tap((session) => {
        this.session.set(session);
        writeStoredSession(session);
      }),
      map((session) => session.user),
    );
  }

  clear(): void {
    this.session.set(null);
    writeStoredSession(null);
  }
}

// localStorage can throw (privacy mode, quota, disabled storage): auth then lasts for the tab only.
function readStoredSession(): LoginResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: LoginResponse | null): void {
  try {
    if (session) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignored on purpose; see readStoredSession.
  }
}

function isSession(value: unknown): value is LoginResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<LoginResponse>;
  return typeof candidate.token === 'string' && typeof candidate.user?.email === 'string';
}
