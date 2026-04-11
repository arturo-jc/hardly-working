import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export interface GitImportRequest {
  repos: string[];
  start?: string;
  end?: string;
}

export interface GitImportResponse {
  results: { repo: string; imported: number }[];
}

export interface GitConfigResponse {
  repos: string[];
}

@Injectable({ providedIn: 'root' })
export class GitHistoryService {
  private http = inject(HttpClient);

  getConfig(): Observable<GitConfigResponse> {
    return this.http.get<GitConfigResponse>(`${API_BASE}/import/git-commits/config`);
  }

  updateConfig(repos: string[]): Observable<GitConfigResponse> {
    return this.http.put<GitConfigResponse>(`${API_BASE}/import/git-commits/config`, { repos });
  }

  importCommits(req: GitImportRequest): Observable<GitImportResponse> {
    return this.http.post<GitImportResponse>(`${API_BASE}/import/git-commits`, req);
  }
}
