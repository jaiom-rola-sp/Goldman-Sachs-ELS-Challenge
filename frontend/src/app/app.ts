import { Component, OnInit, inject, signal, computed, ChangeDetectorRef, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ThemeService } from './services/theme.service';
import { ApiService, MutualFund, MonteCarloResponse } from './api.service';

@Component({
  selector: 'app-root',
  imports: [FormsModule, CommonModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  api = inject(ApiService);
  cdr = inject(ChangeDetectorRef);
  themeService = inject(ThemeService);

  funds = signal<MutualFund[]>([]);
  selectedFundId = signal<string>('');
  principal = signal<number>(10000);
  annualContribution = signal<number>(6000);
  durationValue = signal<number>(10);
  durationUnit = signal<'years' | 'months' | 'days'>('years');
  years = computed(() => {
    const v = this.durationValue();
    switch (this.durationUnit()) {
      case 'months': return v / 12;
      case 'days': return v / 365;
      default: return v;
    }
  });

  principalCurrency = signal<string>('USD');
  contributionCurrency = signal<string>('USD');
  private cachedRates: Record<string, number> | null = null;

  readonly currencies = [
    { code: 'USD', symbol: '$', label: 'USD ($)' },
    { code: 'EUR', symbol: '€', label: 'EUR (€)' },
    { code: 'GBP', symbol: '£', label: 'GBP (£)' },
    { code: 'JPY', symbol: '¥', label: 'JPY (¥)' },
  ];

  currencySymbol = computed(() => this.symbolFor(this.principalCurrency()));
  contributionCurrencySymbol = computed(() => this.symbolFor(this.contributionCurrency()));

  symbolFor(code: string): string {
    return this.currencies.find(c => c.code === code)?.symbol ?? '$';
  }

  principalError = signal<string>('');
  contributionError = signal<string>('');
  durationError = signal<string>('');

  private validateAmount(raw: string): string {
    if (raw === '' || raw === null) return 'Required.';
    const num = parseFloat(raw);
    if (isNaN(num)) return 'Must be a number.';
    if (num < 0) return 'Must be 0 or greater.';
    const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
    if (decimals > 2) return `Max 2 decimal places (e.g. ${num.toFixed(2)}).`;
    return '';
  }

  onPrincipalBlur(event: FocusEvent) {
    const val = (event.target as HTMLInputElement).value;
    this.principalError.set(this.validateAmount(val));
  }

  onContributionBlur(event: FocusEvent) {
    const val = (event.target as HTMLInputElement).value;
    this.contributionError.set(this.validateAmount(val));
  }

  onDurationBlur(event: FocusEvent) {
    const raw = (event.target as HTMLInputElement).value;
    if (raw === '') { this.durationError.set('Required.'); return; }
    const num = parseFloat(raw);
    if (isNaN(num)) { this.durationError.set('Must be a number.'); return; }
    if (num <= 0) { this.durationError.set('Must be greater than 0.'); return; }
    this.durationError.set('');
  }

  loading = signal<boolean>(false);
  result = signal<MonteCarloResponse | null>(null);
  totalReturn = signal<number | null>(null);
  annualRate = signal<number | null>(null);
  ruleOf72Rate = signal<number>(8);

  chartExpanded = false;
  hasChart = false;
  showMedian = signal<boolean>(false);
  showBest = signal<boolean>(false);
  showWorst = signal<boolean>(false);
  private platformId = inject(PLATFORM_ID);
  private plotlyTraces: any[] = [];
  private plotlyLayout: any = {};
  private pathTraceCount = 0;
  private chartEl: HTMLElement | null = null;

  ngOnInit() {
    this.api.getFunds().subscribe({
      next: (f) => {
        this.funds.set(f);
        if (f.length > 0) this.selectedFundId.set(f[0].id);
      },
      error: (e) => console.error(e)
    });
  }

  get selectedFund(): MutualFund | undefined {
    return this.funds().find(f => f.id === this.selectedFundId());
  }

  isDarkMode() {
    return this.themeService.isDarkMode();
  }

  toggleDarkMode() {
    this.themeService.toggleTheme();
  }

  openExpanded() {
    this.chartExpanded = true;
    setTimeout(() => this.renderChart('plotly-modal', true), 0);
  }

  private async renderChart(elementId: string, expanded = false) {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = document.getElementById(elementId);
    if (!el) return;
    this.chartEl = el;
    const Plotly = await import('plotly.js-dist-min');
    const isDark = this.themeService.isDarkMode();
    const bgColor = isDark ? '#0d1e35' : 'white';
    const gridColor = isDark ? '#1e3a5e' : '#e2e8f0';
    const axisColor = isDark ? '#acd4f1' : '#231f20';
    const darkLayout = {
      ...this.plotlyLayout,
      height: expanded ? 500 : 380,
      autosize: true,
      paper_bgcolor: bgColor,
      plot_bgcolor: bgColor,
      font: { color: axisColor },
      xaxis: { ...this.plotlyLayout.xaxis, gridcolor: gridColor, color: axisColor },
      yaxis: { ...this.plotlyLayout.yaxis, gridcolor: gridColor, color: axisColor },
    };
    await Plotly.newPlot(el, this.plotlyTraces, darkLayout, { responsive: true, displaylogo: false });

    const defaultColor = 'rgba(115,153,198,0.2)';
    const highlightColor = isDark ? 'rgba(172,212,241,0.9)' : 'rgba(0,53,95,0.85)';
    const n = this.pathTraceCount;

    (el as any).on('plotly_hover', (data: any) => {
      const idx = data.points[0].curveNumber;
      if (idx >= n) return; // don't restyle overlay traces
      const colors = Array.from({ length: n }, (_, i) => i === idx ? highlightColor : defaultColor);
      const widths = Array.from({ length: n }, (_, i) => i === idx ? 2 : 1);
      Plotly.restyle(el, { 'line.color': colors, 'line.width': widths }, Array.from({ length: n }, (_, i) => i));
    });

    (el as any).on('plotly_unhover', () => {
      const colors = Array.from({ length: n }, () => defaultColor);
      const widths = Array.from({ length: n }, () => 1);
      Plotly.restyle(el, { 'line.color': colors, 'line.width': widths }, Array.from({ length: n }, (_, i) => i));
    });
  }

  async toggleOverlay(type: 'median' | 'best' | 'worst') {
    if (!isPlatformBrowser(this.platformId) || !this.chartEl) return;
    const Plotly = await import('plotly.js-dist-min');
    const n = this.pathTraceCount;
    const idxMap = { median: n, best: n + 1, worst: n + 2 };
    const sigMap = { median: this.showMedian, best: this.showBest, worst: this.showWorst };
    const newVal = !sigMap[type]();
    sigMap[type].set(newVal);
    Plotly.restyle(this.chartEl, { visible: newVal }, [idxMap[type]]);
  }

  private async getRates(): Promise<Record<string, number>> {
    if (this.cachedRates) return this.cachedRates;
    const res = await firstValueFrom(this.api.getExchangeRates());
    this.cachedRates = res.rates;
    return res.rates;
  }

  private toUSD(amount: number, currency: string, rates: Record<string, number>): number {
    if (currency === 'USD') return amount;
    return amount / rates[currency];
  }

  async runSimulation() {
    if (!this.selectedFundId()) return;
    this.loading.set(true);

    let principalUSD = this.principal();
    let contributionUSD = this.annualContribution();

    if (this.principalCurrency() !== 'USD' || this.contributionCurrency() !== 'USD') {
      try {
        const rates = await this.getRates();
        principalUSD = this.toUSD(this.principal(), this.principalCurrency(), rates);
        contributionUSD = this.toUSD(this.annualContribution(), this.contributionCurrency(), rates);
      } catch (e) {
        console.error('Failed to fetch exchange rates', e);
        this.loading.set(false);
        return;
      }
    }

    this.api.simulate({
      fund_id: this.selectedFundId(),
      principal: principalUSD,
      contribution: contributionUSD,
      years: this.years(),
      simulations: 5000
    }).subscribe({
      next: (res) => {
        this.result.set(res);

        // Calculate dynamic total return and annualized return (CAGR) based on median outcome
        const prin = this.principal();
        const totalInvested = prin + (this.annualContribution() * this.years());

        this.totalReturn.set((res.median_value - prin) / prin);
        this.annualRate.set(Math.pow(res.median_value / prin, 1 / this.years()) - 1);

        this.loading.set(false);

        if (res.paths && res.paths.length > 0) {
          const paths = res.paths;
          const maxYear = paths[0].length - 1;
          const allValues = paths.flat();
          const minY = Math.min(...allValues);
          const maxY = Math.max(...allValues);

          // Scale x axis to match selected duration unit
          const unit = this.durationUnit();
          const unitMult = unit === 'months' ? 12 : unit === 'days' ? 365 : 1;
          const unitLabel = unit === 'months' ? 'Month' : unit === 'days' ? 'Day' : 'Year';

          // Fine-grained x values for continuous hover, step scaled per unit (max 500 display steps)
          const fineStep = Math.max(1 / (unitMult * 10), maxYear / 500);
          const numSteps = Math.ceil(maxYear / fineStep);
          const fineX: number[] = Array.from({ length: numSteps + 1 }, (_, i) => Math.min(i * fineStep, maxYear));
          const displayX = fineX.map(x => Math.round(x * unitMult * 100) / 100);
          const floorDisplay = displayX.map(x => Math.floor(x));

          const interpolate = (path: number[], x: number): number => {
            const lo = Math.floor(x), hi = Math.ceil(x);
            if (hi >= path.length) return path[path.length - 1];
            return lo === hi ? path[lo] : path[lo] + (x - lo) * (path[hi] - path[lo]);
          };

          const pathTraces = paths.map((path) => ({
            x: displayX,
            y: fineX.map(x => interpolate(path, x)),
            customdata: floorDisplay,
            type: 'scatter' as const,
            mode: 'lines' as const,
            line: { color: 'rgba(115,153,198,0.2)', width: 1 },
            hovertemplate: `${unitLabel} %{customdata}<br>$%{y:,.0f}<extra></extra>`,
            showlegend: false,
          }));

          this.pathTraceCount = pathTraces.length;

          const gssBrown = '#8B6F47';
          const aggAtPercentile = (p: number) => fineX.map(x => {
            const vals = paths.map(path => interpolate(path, x)).sort((a, b) => a - b);
            return vals[Math.floor((vals.length - 1) * p / 100)];
          });

          const medianTrace = {
            x: displayX, y: aggAtPercentile(50), customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 2, dash: 'solid' },
            hovertemplate: `${unitLabel} %{customdata}<br>Median: $%{y:,.0f}<extra></extra>`,
            showlegend: false, visible: false,
          };
          const bestTrace = {
            x: displayX, y: aggAtPercentile(90), customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 2, dash: 'dash' },
            hovertemplate: `${unitLabel} %{customdata}<br>Best (P90): $%{y:,.0f}<extra></extra>`,
            showlegend: false, visible: false,
          };
          const worstTrace = {
            x: displayX, y: aggAtPercentile(10), customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 2, dash: 'dot' },
            hovertemplate: `${unitLabel} %{customdata}<br>Worst (P10): $%{y:,.0f}<extra></extra>`,
            showlegend: false, visible: false,
          };

          this.plotlyTraces = [...pathTraces, medianTrace, bestTrace, worstTrace];
          this.showMedian.set(false);
          this.showBest.set(false);
          this.showWorst.set(false);

          const maxDisplay = maxYear * unitMult;
          this.plotlyLayout = {
            hovermode: 'closest',
            hoverdistance: -1,
            xaxis: { title: { text: unitLabel }, gridcolor: '#e2e8f0', range: [0, maxDisplay], minallowed: 0, maxallowed: maxDisplay },
            yaxis: { title: { text: 'Portfolio Value (USD)', standoff: 15 }, tickprefix: '$', tickformat: ',.0f', tickpad: 8, gridcolor: '#e2e8f0', range: [minY, maxY], minallowed: minY, maxallowed: maxY, automargin: true },
            paper_bgcolor: 'white',
            plot_bgcolor: 'white',
            margin: { t: 10, r: 10, b: 40, l: 70 },
          };

          this.hasChart = true;
          setTimeout(() => this.renderChart('plotly-inline'), 0);
        }
      },
      error: (e) => {
        console.error(e);
        this.loading.set(false);
      }
    });
  }
}