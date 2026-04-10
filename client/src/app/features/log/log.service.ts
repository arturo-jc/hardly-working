import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export type LogKind = 'file_change' | 'website_visit' | 'commit';

export interface LogFilters {
  kind?: LogKind;
  start?: string;
  end?: string;
  directory?: string;
  url?: string;
  repo?: string;
  browserProfileId?: string;
  page?: number;
  pageSize?: number;
}

export interface LogRow {
  id: number;
  kind: LogKind;
  time: string;
  [key: string]: unknown;
}

export interface LogResponse {
  total: number;
  page: number;
  pageSize: number;
  rows: LogRow[];
}

@Injectable({ providedIn: 'root' })
export class LogService {
  private http = inject(HttpClient);

  list(filters: LogFilters): Observable<LogResponse> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return this.http.get<LogResponse>(`${API_BASE}/logs`, { params });
  }
}
