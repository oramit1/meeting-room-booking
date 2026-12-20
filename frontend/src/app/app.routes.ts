import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { Dashboard } from './features/dashboard/dashboard';
import { Login } from './features/login/login';
import { MyBookings } from './features/my-bookings/my-bookings';

// '' and unknown URLs go to the dashboard; its guard sends logged-out users to /login.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', component: Login },
  { path: 'dashboard', component: Dashboard, canActivate: [authGuard] },
  { path: 'my-bookings', component: MyBookings, canActivate: [authGuard] },
  { path: '**', redirectTo: 'dashboard' },
];
