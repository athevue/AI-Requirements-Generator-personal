import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from './auth.service';
import type { RequirementRow } from '../../features/requirements-export/requirements-export';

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

export type HistoryTitleUpdate = Pick<HistoryEntry, 'id' | 'title' | 'updatedAt'>;

export interface HistoryPage {
  items: HistoryEntry[];
  page: number;
  hasMore: boolean;
}

@Injectable({ providedIn: 'root' })
export class GenerationHistoryApi {
  private readonly http = inject(HttpClient);

  save(id: string | null, rows: RequirementRow[], sourceName = 'Text description') {
    const options = { withCredentials: true, timeout: 15000 };
    return id
      ? this.http.patch<HistoryDetail>(
          `${API_URL}/generation-history/${encodeURIComponent(id)}`,
          { rows },
          options,
        )
      : this.http.post<HistoryDetail>(
          `${API_URL}/generation-history`,
          { rows, sourceName },
          options,
        );
  }

  get(id: string) {
    return this.http.get<HistoryDetail>(`${API_URL}/generation-history/${encodeURIComponent(id)}`, {
      withCredentials: true,
      timeout: 15000,
    });
  }

  rename(id: string, title: string) {
    return this.http.patch<HistoryTitleUpdate>(
      `${API_URL}/generation-history/${encodeURIComponent(id)}/title`,
      { title },
      { withCredentials: true, timeout: 15000 },
    );
  }

  list(page: number, search = '') {
    return this.http.get<HistoryPage>(`${API_URL}/generation-history`, {
      params: search ? { page, search } : { page },
      withCredentials: true,
      timeout: 15000,
    });
  }
}
