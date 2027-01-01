import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input } from '@angular/core';
import { Chart, ChartData, ChartOptions, ChartType, registerables } from 'chart.js';
import { ThemeService } from '../core/theme.service';

Chart.register(...registerables);

@Component({
  selector: 'app-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styles: [`:host { display: block; position: relative; width: 100%; height: 100%; }`],
})
export class ChartComponent {
  type = input.required<ChartType>();
  data = input.required<ChartData<any>>();
  options = input<ChartOptions<any>>({});

  private theme = inject(ThemeService);
  private canvas = document.createElement('canvas');
  private chart?: Chart;

  constructor() {
    inject(ElementRef).nativeElement.appendChild(this.canvas);

    effect(() => {
      const type = this.type();
      const data = this.data();
      const opts = this.options();
      this.theme.mode(); // redibuja al cambiar de tema

      const css = getComputedStyle(document.documentElement);
      Chart.defaults.color = css.getPropertyValue('--text-2').trim();
      Chart.defaults.borderColor = css.getPropertyValue('--border').trim();
      Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;

      this.chart?.destroy();
      this.chart = new Chart(this.canvas, {
        type,
        data,
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 600 }, ...opts },
      } as any);
    });

    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }
}