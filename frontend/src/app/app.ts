import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/theme.service';
import { ConfirmHost } from './shared/confirm';
import { Toasts } from './shared/toasts';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toasts, ConfirmHost],
  template: `<router-outlet /><app-toasts /><app-confirm />`,
})
export class App {
  constructor() {
    inject(ThemeService);
  }
}