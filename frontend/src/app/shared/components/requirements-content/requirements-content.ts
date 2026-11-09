import { Component, computed, input } from '@angular/core';
import {
  METRIC_COLUMNS,
  type RequirementRow,
} from '../../../features/requirements-export/requirements-export';

@Component({
  selector: 'app-requirements-content',
  host: { class: 'block space-y-2 text-left text-sm leading-6 text-ink' },
  templateUrl: './requirements-content.html',
})
export class RequirementsContent {
  readonly rows = input.required<readonly RequirementRow[]>();
  readonly emptyMessage = input('No requirements remain.');
  protected readonly displayRows = computed(() =>
    this.rows().map((row) => ({
      ...row,
      metricText: METRIC_COLUMNS.filter((name) => row.metrics[name])
        .map((name) => `${name}: ${row.metrics[name]}`)
        .join(' · '),
    })),
  );
}
