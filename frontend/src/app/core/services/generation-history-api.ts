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

export interface HistoryDetail extends Omit<HistoryEntry, 'hasSummary'> {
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

  get(id: string) {
    return this.http.get<HistoryDetail>(`${API_URL}/generation-history/${encodeURIComponent(id)}`, {
      withCredentials: true,
      timeout: 15000,
    });
  }

  list(page: number) {
    return this.http.get<HistoryPage>(`${API_URL}/generation-history`, {
      params: { page },
      withCredentials: true,
      timeout: 15000,
    });
  }
}
