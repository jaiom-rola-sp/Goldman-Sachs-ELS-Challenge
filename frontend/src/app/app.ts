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
  private platformId = inject(PLATFORM_ID);
  private plotlyTraces: any[] = [];
  private plotlyLayout: any = {};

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
    const Plotly = await import('plotly.js-dist-min');
    Plotly.newPlot(el, this.plotlyTraces, { ...this.plotlyLayout, height: expanded ? 500 : 280, autosize: true }, { responsive: true, displaylogo: false });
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
          const xLabels = Array.from({ length: res.paths[0].length }, (_, i) => i);
          const maxYear = xLabels[xLabels.length - 1];
          const allValues = res.paths.flat();
          const minY = Math.min(...allValues);
          const maxY = Math.max(...allValues);

          this.plotlyTraces = res.paths.map((path) => ({
            x: xLabels,
            y: path,
            type: 'scatter' as const,
            mode: 'lines' as const,
            line: { color: 'rgba(54,162,235,0.15)', width: 1 },
            hovertemplate: 'Year %{x}<br>$%{y:,.0f}<extra></extra>',
            showlegend: false,
          }));

          this.plotlyLayout = {
            hovermode: 'closest',
            xaxis: { title: { text: 'Year' }, gridcolor: '#e2e8f0', range: [0, maxYear], minallowed: 0, maxallowed: maxYear },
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