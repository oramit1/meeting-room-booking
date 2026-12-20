import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { Dashboard } from './features/dashboard/dashboard';
import { Home } from './features/home/home';
import { Login } from './features/login/login';
import { MyBookings } from './features/my-bookings/my-bookings';

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'login', component: Login },
  { path: 'dashboard', component: Dashboard, canActivate: [authGuard] },
  { path: 'my-bookings', component: MyBookings, canActivate: [authGuard] },
];
