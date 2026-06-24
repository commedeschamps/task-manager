import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { AuthPageComponent } from './features/auth/auth-page.component';
import { TaskBoardComponent } from './features/tasks/task-board/task-board.component';

export const routes: Routes = [
  { path: 'auth', component: AuthPageComponent, canActivate: [guestGuard] },
  { path: '', component: TaskBoardComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: '' }
];
