import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthService } from './auth.service';

/** Uso: <button *hasPermission="'product:create'"> o *hasPermission="['a','b']" (al menos uno) */
@Directive({ selector: '[hasPermission]' })
export class HasPermissionDirective {
  private auth = inject(AuthService);
  private tpl = inject(TemplateRef);
  private vcr = inject(ViewContainerRef);

  hasPermission = input.required<string | string[]>();

  constructor() {
    effect(() => {
      const p = this.hasPermission();
      const ok = this.auth.hasAny(...(Array.isArray(p) ? p : [p]));
      this.vcr.clear();
      if (ok) this.vcr.createEmbeddedView(this.tpl);
    });
  }
}