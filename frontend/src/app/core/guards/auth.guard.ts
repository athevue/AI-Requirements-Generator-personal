import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

// Pages that need an account. Signed-out users go to the login page,
// which sends them back here after they log in.
export const authGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router); // inject() has to run before the await
  const user = await inject(AuthService).restoreSession();
  return user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

// Login and signup pages. Signed-in users go straight to the dashboard.
export const guestGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).restoreSession();
  return user ? router.createUrlTree(['/']) : true;
};

// Account Management. Only admins and root; everyone else goes to the dashboard.
// (The backend checks the role again on every request.)
export const adminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).restoreSession();
  if (!user) return router.createUrlTree(['/login']);
  return user.role === 'admin' || user.role === 'root' ? true : router.createUrlTree(['/']);
};
