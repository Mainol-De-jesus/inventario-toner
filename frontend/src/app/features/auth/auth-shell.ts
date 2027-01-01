import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../shared/icon';

@Component({
  selector: 'app-auth-shell',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="brand-panel">
        <span class="blob b1"></span><span class="blob b2"></span>
        <div class="brand"><span class="logo"><app-icon name="box" [size]="22" /></span><strong>Inventario TI</strong></div>
        <div class="pitch">
          <h1>Control total de tus suministros</h1>
          <p>Tóner, equipos y accesorios con trazabilidad completa de cada movimiento.</p>
          <ul>
            <li><app-icon name="scan" /> Entradas y salidas con escáner</li>
            <li><app-icon name="alert" /> Alertas de stock mínimo</li>
            <li><app-icon name="shield" /> Auditoría de cada acción</li>
          </ul>
        </div>
        <small>© Inventario TI</small>
      </aside>
      <main class="form-panel"><div class="form-card"><ng-content /></div></main>
    </div>`,
  styles: [`
    .auth { display: grid; grid-template-columns: 1.05fr 1fr; min-height: 100vh; }
    .brand-panel { position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;
      padding: 40px 48px; color: #fff; background: linear-gradient(135deg, #312e81, #6d28d9 60%, #4f46e5); }
    .blob { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .5; animation: float 12s ease-in-out infinite alternate; }
    .b1 { width: 340px; height: 340px; background: #22d3ee; top: -80px; right: -60px; }
    .b2 { width: 300px; height: 300px; background: #f472b6; bottom: -90px; left: -60px; animation-delay: -5s; }
    @keyframes float { to { transform: translate(30px, 24px) scale(1.12); } }
    .brand { position: relative; display: flex; align-items: center; gap: 12px; font-size: 18px; }
    .logo { width: 42px; height: 42px; border-radius: 12px; background: rgba(255,255,255,.18); display: grid; place-items: center; backdrop-filter: blur(6px); }
    .pitch { position: relative; max-width: 460px; }
    .pitch h1 { font-size: 40px; line-height: 1.1; margin-bottom: 14px; }
    .pitch p { opacity: .85; font-size: 16px; margin: 0 0 28px; }
    ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 14px; }
    li { display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: rgba(255,255,255,.12); border-radius: 14px; backdrop-filter: blur(6px); }
    small { position: relative; opacity: .7; }
    .form-panel { display: grid; place-items: center; padding: 32px 20px; }
    .form-card { width: 100%; max-width: 420px; animation: fadeUp .4s ease; }
    @media (max-width: 900px) { .auth { grid-template-columns: 1fr; } .brand-panel { display: none; } }
  `],
})
export class AuthShell {}