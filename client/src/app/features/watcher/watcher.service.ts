import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export interface WatcherConfigResponse {
  directories: string[];
  active?: string[];
}

@Injectable({ providedIn: 'root' })
export class WatcherService {
  private http = inject(HttpClient);

  getConfig(): Observable<WatcherConfigResponse> {
    return this.http.get<WatcherConfigResponse>(`${API_BASE}/watcher/config`);
  }

  updateConfig(directories: string[]): Observable<WatcherConfigResponse> {
    return this.http.put<WatcherConfigResponse>(`${API_BASE}/watcher/config`, { directories });
  }

  restart(): Observable<WatcherConfigResponse> {
    return this.http.post<WatcherConfigResponse>(`${API_BASE}/watcher/restart`, {});
  }
}
