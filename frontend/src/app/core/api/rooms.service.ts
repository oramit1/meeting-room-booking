import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { RoomsResponse } from './api.models';

@Injectable({ providedIn: 'root' })
export class RoomsService {
  private readonly http = inject(HttpClient);

  list(): Observable<RoomsResponse> {
    return this.http.get<RoomsResponse>(`${environment.apiUrl}/rooms`);
  }
}
