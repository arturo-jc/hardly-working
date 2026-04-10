import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export interface BrowserImportRequest {
  profiles: string[];
  urls: string[];
  start?: string;
  end?: string;
}

export interface BrowserImportResponse {
  results: { profile: string; imported: number }[];
}

@Injectable({ providedIn: 'root' })
export class BrowserHistoryService {
  private http = inject(HttpClient);

  importHistory(req: BrowserImportRequest): Observable<BrowserImportResponse> {
    return this.http.post<BrowserImportResponse>(`${API_BASE}/import/browser-history`, req);
  }
}
