import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export interface EstimatePeriod {
  start: string;
  end: string;
  durationMs: number;
  events: Array<{ id: number; kind: string; time: string; [key: string]: unknown }>;
}

export interface EstimateResponse {
  thresholdMinutes: number;
  totalActiveMs: number;
  totalActiveMinutes: number;
  periodCount: number;
  periods: EstimatePeriod[];
}

export interface EstimateRequest {
  inactivityThreshold: number;
  start?: string;
  end?: string;
}

@Injectable({ providedIn: 'root' })
export class EstimateService {
  private http = inject(HttpClient);

  estimate(req: EstimateRequest): Observable<EstimateResponse> {
    let params = new HttpParams().set('inactivityThreshold', String(req.inactivityThreshold));
    if (req.start) params = params.set('start', req.start);
    if (req.end) params = params.set('end', req.end);
    return this.http.get<EstimateResponse>(`${API_BASE}/estimate`, { params });
  }
}
