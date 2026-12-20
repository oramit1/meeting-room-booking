import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BookingsResponse,
  CancelBookingResponse,
  CreateBookingRequest,
  CreateBookingResponse,
  MyBookingsResponse,
} from './api.models';

@Injectable({ providedIn: 'root' })
export class BookingsService {
  private readonly http = inject(HttpClient);

  /** Active bookings overlapping the given day (YYYY-MM-DD, Asia/Jerusalem). */
  listForDay(date: string): Observable<BookingsResponse> {
    return this.http.get<BookingsResponse>(`${environment.apiUrl}/bookings`, { params: { date } });
  }

  /** The current user's bookings, active and cancelled, newest first. */
  listMine(): Observable<MyBookingsResponse> {
    return this.http.get<MyBookingsResponse>(`${environment.apiUrl}/bookings/me`);
  }

  /** Full response, so callers can tell 201 (created) from 200 (idempotent replay). */
  create(request: CreateBookingRequest): Observable<HttpResponse<CreateBookingResponse>> {
    return this.http.post<CreateBookingResponse>(`${environment.apiUrl}/bookings`, request, {
      observe: 'response',
    });
  }

  cancel(bookingId: number): Observable<CancelBookingResponse> {
    return this.http.post<CancelBookingResponse>(`${environment.apiUrl}/bookings/${bookingId}/cancel`, {});
  }
}
