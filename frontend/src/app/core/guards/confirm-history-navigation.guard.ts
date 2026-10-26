import { inject } from '@angular/core';
import { type CanDeactivateFn, Router } from '@angular/router';

// History navigation prompts; sidebar links and other app navigation proceed normally.
export const confirmHistoryNavigation: CanDeactivateFn<unknown> = () => {
  const navigation = inject(Router).currentNavigation();
  return navigation?.trigger !== 'popstate' ||
    window.confirm('Are you sure you want to navigate away?');
};
