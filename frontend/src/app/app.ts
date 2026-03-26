import { Component, OnInit, inject, signal, computed, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ThemeService } from './services/theme.service';
import { ApiService, MutualFund, MonteCarloResponse } from './api.service';
import { ChartConfiguration, ChartOptions } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';

@Component({
  selector: 'app-root',
  imports: [FormsModule, CommonModule, BaseChartDirective],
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

  lineChartData: ChartConfiguration<'line'>['data'] | undefined;
  lineChartOptions: ChartOptions<'line'> = { responsive: true, plugins: { legend: { display: false } } };

  barChartData: ChartConfiguration<'bar'>['data'] | undefined;
  barChartOptions: ChartOptions<'bar'> = { responsive: true, plugins: { legend: { display: false } } };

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

        // Map paths to Line Chart
        if (res.paths && res.paths.length > 0) {
          const labels = Array.from({length: res.paths[0].length}, (_, i) => `Year ${i}`);
          const datasets = res.paths.map((path, index) => ({
            data: path,
            label: `Path ${index + 1}`,
            borderColor: 'rgba(54, 162, 235, 0.3)',
            borderWidth: 1,
            pointRadius: 0,
            fill: false
          }));
          this.lineChartData = { labels, datasets };
        }

        // Map final_values to Histogram (Bar Chart)
        if (res.final_values && res.final_values.length > 0) {
           const min = Math.min(...res.final_values);
           const max = Math.max(...res.final_values);
           const binCount = 30;
           const binSize = (max - min) / binCount;
           const bins = new Array(binCount).fill(0);

           res.final_values.forEach(val => {
             let binIndex = Math.floor((val - min) / binSize);
             if (binIndex >= binCount) binIndex = binCount - 1;
             bins[binIndex]++;
           });

           const labels = Array.from({length: binCount}, (_, i) => `$${Math.round(min + (i * binSize))}`);
           this.barChartData = {
             labels,
             datasets: [{ data: bins, label: 'Frequency', backgroundColor: 'rgba(75, 192, 192, 0.6)' }]
           };
        }
      },
      error: (e) => {
        console.error(e);
        this.loading.set(false);
      }
    });
  }
}