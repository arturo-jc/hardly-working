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

@Injectable({ providedIn: 'root' })
export class GitHistoryService {
  private http = inject(HttpClient);

  importCommits(req: GitImportRequest): Observable<GitImportResponse> {
    return this.http.post<GitImportResponse>(`${API_BASE}/import/git-commits`, req);
  }
}
