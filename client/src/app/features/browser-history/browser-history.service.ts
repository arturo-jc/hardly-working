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

export interface BrowserConfigResponse {
  profiles: string[];
  urls: string[];
}

@Injectable({ providedIn: 'root' })
export class BrowserHistoryService {
  private http = inject(HttpClient);

  getConfig(): Observable<BrowserConfigResponse> {
    return this.http.get<BrowserConfigResponse>(`${API_BASE}/import/browser-history/config`);
  }

  updateConfig(profiles: string[], urls: string[]): Observable<BrowserConfigResponse> {
    return this.http.put<BrowserConfigResponse>(`${API_BASE}/import/browser-history/config`, {
      profiles,
      urls,
    });
  }

  importHistory(req: BrowserImportRequest): Observable<BrowserImportResponse> {
    return this.http.post<BrowserImportResponse>(`${API_BASE}/import/browser-history`, req);
  }
}
