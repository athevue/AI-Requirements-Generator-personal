import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from './auth.service';

export interface HistoryEntry {
  id: string;
  title: string;
  sourceName: string;
  updatedAt: string;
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
}
