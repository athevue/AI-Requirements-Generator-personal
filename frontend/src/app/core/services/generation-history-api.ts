import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from './auth.service';

export interface HistoryEntry {
  id: string;
  title: string;
  sourceName: string;
  hasSummary: boolean;
  updatedAt: string;
}

export interface HistoryDetail {
  summary: string | null;
}

export interface HistoryPage {
  items: HistoryEntry[];
  page: number;
  hasMore: boolean;
}

@Injectable({ providedIn: 'root' })
export class GenerationHistoryApi {
  private readonly http = inject(HttpClient);

  list(page: number) {
    return this.http.get<HistoryPage>(`${API_URL}/generation-history`, {
      params: { page },
      withCredentials: true,
      timeout: 15000,
    });
  }

  get(id: string) {
    return this.http.get<HistoryDetail>(`${API_URL}/generation-history/${id}`, {
      withCredentials: true,
      timeout: 15000,
    });
  }
}
