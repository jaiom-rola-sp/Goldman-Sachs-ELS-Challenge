import { Component, OnInit, inject, signal, computed, ChangeDetectorRef, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ThemeService } from './services/theme.service';
import { AuthService } from './services/auth.service';
import { Router } from '@angular/router';
import { ApiService, AIPortfolioRequest, CompareRequest, CompareResponse, MutualFund, MonteCarloResponse, SaveInvestmentRequest, InvestmentRecord, FundSnapshot } from './api.service';
import { AgGridAngular } from 'ag-grid-angular';
import type { ColDef, GridApi, GridReadyEvent, CellClickedEvent, SelectionChangedEvent } from 'ag-grid-community';

interface AIAllocation {
  ticker: string;
  weight_percent: number;
  dollar_amount: number;
  rationale: string;
  risk_level: string;
}

interface AIAlternative {
  ticker: string;
  reason: string;
}

interface AIPortfolioResult {
  portfolio_personality: string;
  personality_icon: string;
  summary: string;
  allocations: AIAllocation[];
  expected_return_low: number;
  expected_return_high: number;
  expected_final_value_low: number;
  expected_final_value_high: number;
  alternatives: AIAlternative[];
  risk_warning: string;
  equal_weight_return: number;
  equal_weight_value: number;
  market_baseline_return: number;
  market_baseline_value: number;
}

@Component({
  selector: 'app-main',
  imports: [FormsModule, CommonModule, AgGridAngular],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  api = inject(ApiService);
  cdr = inject(ChangeDetectorRef);
  themeService = inject(ThemeService);
  authService = inject(AuthService);
  private router = inject(Router);

  funds = signal<MutualFund[]>([]);
  selectedFundId = signal<string>('');
  selectedCompareFundId = signal<string>('');
  isCompareMode = signal<boolean>(false);
  isAIMode = signal<boolean>(false);
  isHistoryMode = signal<boolean>(false);

  // Investment history
  investments = signal<InvestmentRecord[]>([]);
  checkedInvestmentIds = signal<string[]>([]);
  historySaving = signal<boolean>(false);
  historySaveMsg = signal<string>('');
  private historyGridApi: GridApi | null = null;
  readonly historyColDefs: ColDef[] = [
    { checkboxSelection: true, headerCheckboxSelection: true, width: 44, pinned: 'left', resizable: false, sortable: false, filter: false },
    { field: 'created_at', headerName: 'Date', width: 140, sort: 'desc' },
    { field: 'fund_ticker', headerName: 'Ticker', width: 90 },
    { field: 'fund_name', headerName: 'Fund', flex: 1, minWidth: 160 },
    { field: 'principal', headerName: 'Principal', width: 120, valueFormatter: (p: any) => '$' + Number(p.value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { field: 'annual_contribution', headerName: 'Ann. Contrib.', width: 130, valueFormatter: (p: any) => '$' + Number(p.value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
    { field: 'duration_years', headerName: 'Years', width: 80 },
    { field: 'expected_return_rate', headerName: 'Exp. Return', width: 115, valueFormatter: (p: any) => (p.value * 100).toFixed(2) + '%' },
    { field: 'projected_value', headerName: 'Final Value', width: 145, valueFormatter: (p: any) => '$' + Math.round(p.value).toLocaleString() },
    { field: 'notes', headerName: 'Notes', flex: 1, minWidth: 120 },
    {
      headerName: '', width: 48, resizable: false, sortable: false, filter: false, pinned: 'right',
      cellRenderer: () => '<span style="cursor:pointer;color:#dc2626;font-weight:700;font-size:1rem;line-height:1">✕</span>',
      onCellClicked: (e: CellClickedEvent) => this.deleteInvestment(e.data.id),
    },
  ];
  syncInputs = signal<boolean>(true);
  principal = signal<number>(10000);
  annualContribution = signal<number>(6000);
  durationValue = signal<number>(10);
  durationUnit = signal<'years' | 'months' | 'days'>('years');
  principalB = signal<number>(10000);
  annualContributionB = signal<number>(6000);
  durationValueB = signal<number>(10);
  durationUnitB = signal<'years' | 'months' | 'days'>('years');
  years = computed(() => {
    const v = this.durationValue();
    switch (this.durationUnit()) {
      case 'months': return v / 12;
      case 'days': return v / 365;
      default: return v;
    }
  });
  yearsB = computed(() => {
    const v = this.durationValueB();
    switch (this.durationUnitB()) {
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
  compareResult = signal<CompareResponse | null>(null);
  totalReturn = signal<number | null>(null);
  annualRate = signal<number | null>(null);
  ruleOf72Rate = signal<number>(8);

  chartExpanded = false;
  hasChart = false;
  showMedian = signal<boolean>(true);
  showRange = signal<boolean>(true);
  showBestWorst = signal<boolean>(true);
  private platformId = inject(PLATFORM_ID);
  private plotlyTraces: any[] = [];
  private plotlyLayout: any = {};
  private pathTraceCount = 0;
  private pathTraceDefaultColors: string[] = [];
  private pathTraceHighlightColors: string[] = [];
  private chartEl: HTMLElement | null = null;
  private overlayTraceIndices = {
    rangeLower: -1,
    rangeUpper: -1,
    median: -1,
    best: -1,
    worst: -1,
  };

  // AI Portfolio Optimizer
  aiSelectedFundIds = signal<string[]>([]);
  aiDropdownOpen = signal<boolean>(false);
  aiRisk = signal<number>(5);
  aiHorizon = signal<number>(5);
  aiAmount = signal<number>(10000);
  aiLoading = signal<boolean>(false);
  aiResult = signal<AIPortfolioResult | null>(null);
  aiError = signal<string>('');
  readonly aiDonutColors = ['#00355f', '#7399c6', '#8B6F47', '#acd4f1', '#4a6d8c', '#c47840', '#3a5a70', '#9b8060', '#5a7a9a', '#b8964e'];
  protected Math = Math;

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  ngOnInit() {
    this.api.getFunds().subscribe({
      next: (f) => {
        this.funds.set(f);
        if (f.length > 0) {
          this.selectedFundId.set(f[0].id);
          this.selectedCompareFundId.set(f.length > 1 ? f[1].id : f[0].id);
        }
      },
      error: (e) => console.error(e)
    });
  }

  get selectedFund(): MutualFund | undefined {
    return this.funds().find(f => f.id === this.selectedFundId());
  }

  get selectedFundB(): MutualFund | undefined {
    return this.funds().find(f => f.id === this.selectedCompareFundId());
  }

  onCompareModeChange(enabled: boolean) {
    this.isAIMode.set(false);
    this.isHistoryMode.set(false);
    this.isCompareMode.set(enabled);
    this.result.set(null);
    this.compareResult.set(null);
    this.totalReturn.set(null);
    this.annualRate.set(null);
    this.hasChart = false;
    this.pathTraceCount = 0;
    this.pathTraceDefaultColors = [];
    this.pathTraceHighlightColors = [];
  }

  onAIModeChange() {
    this.isAIMode.set(true);
    this.isCompareMode.set(false);
    this.isHistoryMode.set(false);
  }

  onHistoryModeChange() {
    this.isHistoryMode.set(true);
    this.isAIMode.set(false);
    this.isCompareMode.set(false);
    this.loadInvestments();
  }

  loadInvestments() {
    this.api.getInvestments().subscribe({
      next: list => {
        this.investments.set(list);
        this.checkedInvestmentIds.set(list.map(r => r.id));
        setTimeout(() => this.redrawCheckedChart(), 100);
      }
    });
  }

  isInvestmentChecked(id: string): boolean {
    return this.checkedInvestmentIds().includes(id);
  }

  toggleInvestmentCheck(id: string) {
    this.checkedInvestmentIds.update(ids =>
      ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]
    );
    this.redrawCheckedChart();
  }

  deleteInvestmentFromList(id: string) {
    this.api.deleteInvestment(id).subscribe({
      next: () => {
        this.investments.update(list => list.filter(r => r.id !== id));
        this.checkedInvestmentIds.update(ids => ids.filter(i => i !== id));
        this.redrawCheckedChart();
      },
    });
  }

  checkAllInvestments() {
    this.checkedInvestmentIds.set(this.investments().map(r => r.id));
    this.redrawCheckedChart();
  }

  checkNoneInvestments() {
    this.checkedInvestmentIds.set([]);
    this.redrawCheckedChart();
  }

  redrawCheckedChart() {
    const ids = this.checkedInvestmentIds();
    const checked = this.investments().filter(r => ids.includes(r.id));
    setTimeout(() => this.drawHistoryChart(checked), 0);
  }

  saveCurrentInvestment(record: SaveInvestmentRequest) {
    this.historySaving.set(true);
    this.historySaveMsg.set('');
    this.api.saveInvestment(record).subscribe({
      next: () => {
        this.historySaving.set(false);
        this.historySaveMsg.set('Saved!');
        setTimeout(() => this.historySaveMsg.set(''), 2500);
      },
      error: () => {
        this.historySaving.set(false);
        this.historySaveMsg.set('Save failed.');
      },
    });
  }

  deleteInvestment(id: string) {
    this.deleteInvestmentFromList(id);
  }

  onHistoryGridReady(e: GridReadyEvent) {
    this.historyGridApi = e.api;
  }

  onHistorySelectionChanged(e: SelectionChangedEvent) {
    const selected: InvestmentRecord[] = e.api.getSelectedRows();
    this.drawHistoryChart(selected);
  }

  async drawHistoryChart(selected: InvestmentRecord[] = []) {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = document.getElementById('history-chart');
    if (!el) return;

    const Plotly = await import('plotly.js-dist-min');

    // Nothing checked — clear the chart
    if (!selected.length) {
      await Plotly.react(el, [], {});
      return;
    }

    const records = selected;

    // Only plot rows that have snapshot data
    const toPlot = records.filter(r => r.snapshots && r.snapshots.length > 0);
    // For rows without snapshots, reconstruct a simple compound-growth curve
    const allRows = records.map(r => {
      if (r.snapshots && r.snapshots.length > 0) return r;
      const years = Math.round(r.duration_years);
      const rate = r.expected_return_rate;
      const synth: FundSnapshot[] = Array.from({ length: years + 1 }, (_, t) => ({
        year: t,
        value: r.principal * Math.pow(1 + rate, t),
      }));
      return { ...r, snapshots: synth };
    });

    const dark = this.themeService.isDarkMode();
    const bg = dark ? '#0d1e35' : '#ffffff';
    const gridColor = dark ? '#1e3a5e' : '#e2e8f0';
    const axisColor = dark ? '#acd4f1' : '#58575a';
    const colors = ['#00355f','#7399c6','#acd4f1','#8B6F47','#4a7fa5','#2d5a8e'];

    const traces: any[] = allRows.map((r, i) => ({
      x: r.snapshots.map((s: FundSnapshot) => s.year),
      y: r.snapshots.map((s: FundSnapshot) => s.value),
      mode: 'lines',
      name: `${r.fund_ticker} (${r.created_at})`,
      line: { color: colors[i % colors.length], width: 2 },
      hovertemplate: `${r.fund_ticker}<br>Year %{x}<br>$%{y:,.0f}<extra></extra>`,
    }));

    await Plotly.newPlot(el, traces, {
      paper_bgcolor: bg, plot_bgcolor: bg,
      margin: { t: 10, r: 10, b: 50, l: 70 },
      xaxis: { color: axisColor, gridcolor: gridColor, title: 'Year' },
      yaxis: { color: axisColor, gridcolor: gridColor, tickprefix: '$', tickformat: ',.0f' },
      legend: { font: { color: axisColor }, bgcolor: 'transparent' },
    }, { responsive: true, displaylogo: false });
  }

  toggleAIFund(fundId: string) {
    this.aiSelectedFundIds.update(ids =>
      ids.includes(fundId) ? ids.filter(id => id !== fundId) : [...ids, fundId]
    );
  }

  isAIFundSelected(fundId: string): boolean {
    return this.aiSelectedFundIds().includes(fundId);
  }

  getAIFundTicker(fundId: string): string {
    return this.funds().find(f => f.id === fundId)?.ticker ?? fundId;
  }

  getSelectedFund(): MutualFund | undefined {
    return this.funds().find(f => f.id === this.selectedFundId());
  }

  saveSingleFundInvestment() {
    const fund = this.getSelectedFund();
    const res = this.result();
    if (!fund || !res) return;
    const path = res.median_path ?? [];
    const snapshots: FundSnapshot[] = path.map((v, i) => ({ year: i, value: v }));
    this.saveCurrentInvestment({
      fund_ticker: fund.ticker,
      fund_name: fund.name,
      principal: this.principal(),
      annual_contribution: this.annualContribution(),
      duration_years: this.years(),
      expected_return_rate: fund.expected_return_rate,
      projected_value: res.median_value,
      snapshots,
    });
  }

  saveAIInvestment() {
    const res = this.aiResult();
    if (!res) return;
    const midReturn = (res.expected_return_low + res.expected_return_high) / 200;
    const horizon = this.aiHorizon();
    const amount = this.aiAmount();
    const snapshots: FundSnapshot[] = Array.from({ length: horizon + 1 }, (_, t) => ({
      year: t,
      value: amount * Math.pow(1 + midReturn, t),
    }));
    this.saveCurrentInvestment({
      fund_ticker: this.aiSelectedFundIds().join('+'),
      fund_name: res.portfolio_personality,
      principal: amount,
      annual_contribution: 0,
      duration_years: horizon,
      expected_return_rate: midReturn,
      projected_value: (res.expected_final_value_low + res.expected_final_value_high) / 2,
      snapshots,
    });
  }

  runAIOptimizer() {
    const selectedIds = this.aiSelectedFundIds();
    if (selectedIds.length === 0) { this.aiError.set('Select at least one fund.'); return; }

    const tickers = this.funds()
      .filter(f => selectedIds.includes(f.id))
      .map(f => f.ticker);

    const request: AIPortfolioRequest = {
      tickers,
      riskTolerance: this.aiRisk(),
      years: this.aiHorizon(),
      initialInvestment: this.aiAmount(),
    };

    this.aiLoading.set(true);
    this.aiError.set('');
    this.aiResult.set(null);

    this.api.aiPortfolio(request).subscribe({
      next: (result: AIPortfolioResult) => {
        this.aiResult.set(result);
        this.aiLoading.set(false);
        setTimeout(() => { this.drawDonutChart(); this.drawEquityCurve(); }, 50);
      },
      error: (e: any) => {
        this.aiError.set(e?.error?.detail ?? e?.message ?? 'Something went wrong. Check the server logs.');
        this.aiLoading.set(false);
      },
    });
  }

  private drawDonutChart() {
    if (!isPlatformBrowser(this.platformId)) return;
    const canvas = document.getElementById('ai-donut-chart') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const result = this.aiResult();
    if (!result) return;

    const allocations = result.allocations;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.min(w, h) / 2 - 8;
    const innerR = outerR * 0.55;

    ctx.clearRect(0, 0, w, h);

    let startAngle = -Math.PI / 2;
    allocations.forEach((alloc, i) => {
      const sliceAngle = (alloc.weight_percent / 100) * 2 * Math.PI;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, startAngle + sliceAngle);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fillStyle = this.aiDonutColors[i % this.aiDonutColors.length];
      ctx.fill();
      ctx.strokeStyle = this.themeService.isDarkMode() ? '#0d1e35' : 'white';
      ctx.lineWidth = 2;
      ctx.stroke();
      startAngle += sliceAngle;
    });

    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, 2 * Math.PI);
    ctx.fillStyle = this.themeService.isDarkMode() ? '#0d1e35' : 'white';
    ctx.fill();
  }

  async drawEquityCurve() {
    if (!isPlatformBrowser(this.platformId)) return;
    const result = this.aiResult();
    if (!result) return;

    const el = document.getElementById('ai-equity-chart');
    if (!el) return;

    const Plotly = await import('plotly.js-dist-min');
    const horizon = this.aiHorizon();
    const amount = this.aiAmount();
    const xs = Array.from({ length: horizon + 1 }, (_, i) => i);

    const rLow = result.expected_return_low / 100;
    const rHigh = result.expected_return_high / 100;
    const rEq = result.equal_weight_return / 100;
    const rMkt = result.market_baseline_return / 100;

    const valuesLow = xs.map(t => amount * Math.pow(1 + rLow, t));
    const valuesHigh = xs.map(t => amount * Math.pow(1 + rHigh, t));
    const valuesMid = xs.map(t => amount * Math.pow(1 + (rLow + rHigh) / 2, t));
    const valuesEq = xs.map(t => amount * Math.pow(1 + rEq, t));
    const valuesMkt = xs.map(t => amount * Math.pow(1 + rMkt, t));

    const dark = this.themeService.isDarkMode();
    const bg = dark ? '#0d1e35' : '#ffffff';
    const gridColor = dark ? '#1e3a5e' : '#e2e8f0';
    const axisColor = dark ? '#acd4f1' : '#58575a';
    const gsBlue = '#00355f';
    const gsMid = '#7399c6';
    const gsLight = '#acd4f1';

    const traces: any[] = [
      // Shaded band (fill between high and low)
      {
        x: [...xs, ...xs.slice().reverse()],
        y: [...valuesHigh, ...valuesLow.slice().reverse()],
        fill: 'toself',
        fillcolor: dark ? 'rgba(115,153,198,0.15)' : 'rgba(0,53,95,0.08)',
        line: { color: 'transparent' },
        hoverinfo: 'skip',
        showlegend: false,
        name: 'AI range',
      },
      // AI mid line
      {
        x: xs, y: valuesMid,
        mode: 'lines',
        name: 'AI Optimized',
        line: { color: gsBlue, width: 2.5 },
        hovertemplate: 'Year %{x}<br>AI Optimized: $%{y:,.0f}<extra></extra>',
      },
      // Equal weight baseline
      {
        x: xs, y: valuesEq,
        mode: 'lines',
        name: 'Equal Weight',
        line: { color: gsMid, width: 2, dash: 'dot' },
        hovertemplate: 'Year %{x}<br>Equal Weight: $%{y:,.0f}<extra></extra>',
      },
      // S&P 500 market baseline
      {
        x: xs, y: valuesMkt,
        mode: 'lines',
        name: 'S&P 500 (10%)',
        line: { color: gsLight, width: 1.5, dash: 'dash' },
        hovertemplate: 'Year %{x}<br>S&P 500: $%{y:,.0f}<extra></extra>',
      },
    ];

    const layout: any = {
      paper_bgcolor: bg,
      plot_bgcolor: bg,
      margin: { t: 10, r: 10, b: 40, l: 60 },
      xaxis: {
        title: 'Year',
        gridcolor: gridColor,
        color: axisColor,
        tickfont: { size: 11 },
        dtick: Math.max(1, Math.floor(horizon / 5)),
      },
      yaxis: {
        tickprefix: '$',
        tickformat: ',.0f',
        gridcolor: gridColor,
        color: axisColor,
        tickfont: { size: 11 },
      },
      legend: {
        font: { color: axisColor, size: 11 },
        bgcolor: 'transparent',
        x: 0.02, y: 0.98,
        xanchor: 'left', yanchor: 'top',
      },
      hoverdistance: -1,
    };

    await Plotly.newPlot(el, traces, layout, { responsive: true, displaylogo: false });
  }

  isDarkMode() {
    return this.themeService.isDarkMode();
  }

  toggleDarkMode() {
    this.themeService.toggleTheme();
    void this.refreshChartTheme();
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

    const n = this.pathTraceCount;
    const fallbackDefault = 'rgba(115,153,198,0.2)';
    const fallbackHighlight = isDark ? 'rgba(172,212,241,0.9)' : 'rgba(0,53,95,0.85)';
    const defaultColors = this.pathTraceDefaultColors.length === n
      ? this.pathTraceDefaultColors
      : Array.from({ length: n }, () => fallbackDefault);
    const highlightColors = this.pathTraceHighlightColors.length === n
      ? this.pathTraceHighlightColors
      : Array.from({ length: n }, () => fallbackHighlight);

    (el as any).on('plotly_hover', (data: any) => {
      const idx = data.points[0].curveNumber;
      if (idx >= n) return; // don't restyle overlay traces
      const colors = Array.from({ length: n }, (_, i) => i === idx ? highlightColors[i] : defaultColors[i]);
      const widths = Array.from({ length: n }, (_, i) => i === idx ? 2 : 1);
      Plotly.restyle(el, { 'line.color': colors, 'line.width': widths }, Array.from({ length: n }, (_, i) => i));
    });

    (el as any).on('plotly_unhover', () => {
      const colors = Array.from({ length: n }, (_, i) => defaultColors[i]);
      const widths = Array.from({ length: n }, () => 1);
      Plotly.restyle(el, { 'line.color': colors, 'line.width': widths }, Array.from({ length: n }, (_, i) => i));
    });
  }

  private async refreshChartTheme() {
    if (!isPlatformBrowser(this.platformId) || !this.hasChart) return;

    const Plotly = await import('plotly.js-dist-min');
    const isDark = this.themeService.isDarkMode();
    const bgColor = isDark ? '#0d1e35' : 'white';
    const gridColor = isDark ? '#1e3a5e' : '#e2e8f0';
    const axisColor = isDark ? '#acd4f1' : '#231f20';

    const chartIds = ['plotly-inline', 'plotly-modal'];
    for (const chartId of chartIds) {
      const el = document.getElementById(chartId) as any;
      if (!el || !el.data) continue;

      await Plotly.relayout(el, {
        paper_bgcolor: bgColor,
        plot_bgcolor: bgColor,
        font: { color: axisColor },
        'xaxis.gridcolor': gridColor,
        'xaxis.color': axisColor,
        'yaxis.gridcolor': gridColor,
        'yaxis.color': axisColor,
      });
    }
  }

  async toggleOverlay(type: 'median' | 'range' | 'bestWorst') {
    if (!isPlatformBrowser(this.platformId) || !this.chartEl || this.compareResult()) return;
    const Plotly = await import('plotly.js-dist-min');
    if (type === 'median') {
      const newVal = !this.showMedian();
      this.showMedian.set(newVal);
      Plotly.restyle(this.chartEl, { visible: newVal }, [this.overlayTraceIndices.median]);
      return;
    }
    if (type === 'bestWorst') {
      const newVal = !this.showBestWorst();
      this.showBestWorst.set(newVal);
      Plotly.restyle(this.chartEl, { visible: newVal }, [this.overlayTraceIndices.best, this.overlayTraceIndices.worst]);
      return;
    }

    const newVal = !this.showRange();
    this.showRange.set(newVal);
    Plotly.restyle(this.chartEl, { visible: newVal }, [this.overlayTraceIndices.rangeLower, this.overlayTraceIndices.rangeUpper]);
  }

  async runCalculation() {
    if (this.isCompareMode()) {
      await this.runComparison();
      return;
    }
    await this.runSimulation();
  }

  canDownloadSimulationCsv(): boolean {
    return !!this.result() || !!this.compareResult();
  }

  downloadSimulationCsv(): void {
    if (this.compareResult()) {
      this.downloadComparisonCsv();
      return;
    }

    const simulation = this.result();
    if (!simulation) return;

    const fund = this.selectedFund;
    const years = this.years();
    const unit = this.durationUnit();

    const rows: string[][] = [[
      'dataset',
      'fund_id',
      'fund_ticker',
      'fund_name',
      'years',
      'duration_unit',
      'step_index',
      'year_fraction',
      'path_index',
      'value',
      'metric',
    ]];

    rows.push([
      'summary',
      fund?.id ?? '',
      fund?.ticker ?? '',
      fund?.name ?? '',
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.median_value.toString(),
      'median_value',
    ]);
    rows.push([
      'summary',
      fund?.id ?? '',
      fund?.ticker ?? '',
      fund?.name ?? '',
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.percentile_10.toString(),
      'percentile_10',
    ]);
    rows.push([
      'summary',
      fund?.id ?? '',
      fund?.ticker ?? '',
      fund?.name ?? '',
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.percentile_90.toString(),
      'percentile_90',
    ]);

    this.appendPathRows(rows, 'percentile_10_path', simulation.percentile_10_path, years, fund?.id, fund?.ticker, fund?.name, unit);
    this.appendPathRows(rows, 'median_path', simulation.median_path, years, fund?.id, fund?.ticker, fund?.name, unit);
    this.appendPathRows(rows, 'percentile_90_path', simulation.percentile_90_path, years, fund?.id, fund?.ticker, fund?.name, unit);

    (simulation.paths ?? []).forEach((path, pathIndex) => {
      this.appendPathRows(rows, 'sample_path', path, years, fund?.id, fund?.ticker, fund?.name, unit, pathIndex);
    });

    (simulation.final_values ?? []).forEach((value, i) => {
      rows.push([
        'final_values',
        fund?.id ?? '',
        fund?.ticker ?? '',
        fund?.name ?? '',
        years.toString(),
        unit,
        '',
        '',
        i.toString(),
        value.toString(),
        'final_value',
      ]);
    });

    const ticker = fund?.ticker ?? 'fund';
    this.triggerCsvDownload(rows, `simulation-${ticker.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  private downloadComparisonCsv(): void {
    const compare = this.compareResult();
    if (!compare) return;

    const rows: string[][] = [[
      'dataset',
      'fund_id',
      'fund_ticker',
      'fund_name',
      'years',
      'duration_unit',
      'step_index',
      'year_fraction',
      'path_index',
      'value',
      'metric',
    ]];

    const yearsA = this.years();
    const yearsB = this.syncInputs() ? this.years() : this.yearsB();
    const unitA = this.durationUnit();
    const unitB = this.syncInputs() ? this.durationUnit() : this.durationUnitB();

    this.appendSimulationSection(rows, compare.fund_a.fund_id, compare.fund_a.ticker, compare.fund_a.fund_name, compare.fund_a.simulation, yearsA, unitA);
    this.appendSimulationSection(rows, compare.fund_b.fund_id, compare.fund_b.ticker, compare.fund_b.fund_name, compare.fund_b.simulation, yearsB, unitB);

    rows.push([
      'comparison_summary',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      compare.comparison_summary.median_difference.toString(),
      'median_difference',
    ]);
    rows.push([
      'comparison_summary',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      compare.comparison_summary.median_difference_pct.toString(),
      'median_difference_pct',
    ]);

    const name = `simulation-compare-${compare.fund_a.ticker.toLowerCase()}-vs-${compare.fund_b.ticker.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    this.triggerCsvDownload(rows, name);
  }

  private appendSimulationSection(
    rows: string[][],
    fundId: string,
    ticker: string,
    fundName: string,
    simulation: MonteCarloResponse,
    years: number,
    unit: 'years' | 'months' | 'days',
  ): void {
    rows.push([
      'summary',
      fundId,
      ticker,
      fundName,
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.median_value.toString(),
      'median_value',
    ]);
    rows.push([
      'summary',
      fundId,
      ticker,
      fundName,
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.percentile_10.toString(),
      'percentile_10',
    ]);
    rows.push([
      'summary',
      fundId,
      ticker,
      fundName,
      years.toString(),
      unit,
      '',
      '',
      '',
      simulation.percentile_90.toString(),
      'percentile_90',
    ]);

    this.appendPathRows(rows, 'percentile_10_path', simulation.percentile_10_path, years, fundId, ticker, fundName, unit);
    this.appendPathRows(rows, 'median_path', simulation.median_path, years, fundId, ticker, fundName, unit);
    this.appendPathRows(rows, 'percentile_90_path', simulation.percentile_90_path, years, fundId, ticker, fundName, unit);

    (simulation.paths ?? []).forEach((path, pathIndex) => {
      this.appendPathRows(rows, 'sample_path', path, years, fundId, ticker, fundName, unit, pathIndex);
    });

    (simulation.final_values ?? []).forEach((value, i) => {
      rows.push([
        'final_values',
        fundId,
        ticker,
        fundName,
        years.toString(),
        unit,
        '',
        '',
        i.toString(),
        value.toString(),
        'final_value',
      ]);
    });
  }

  private appendPathRows(
    rows: string[][],
    dataset: string,
    path: number[] | undefined,
    years: number,
    fundId?: string,
    ticker?: string,
    fundName?: string,
    unit: 'years' | 'months' | 'days' = 'years',
    pathIndex?: number,
  ): void {
    if (!path || path.length === 0) return;
    const step = path.length > 1 ? years / (path.length - 1) : 0;
    path.forEach((value, i) => {
      rows.push([
        dataset,
        fundId ?? '',
        ticker ?? '',
        fundName ?? '',
        years.toString(),
        unit,
        i.toString(),
        (i * step).toString(),
        pathIndex !== undefined ? pathIndex.toString() : '',
        value.toString(),
        dataset,
      ]);
    });
  }

  private triggerCsvDownload(rows: string[][], filename: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const csv = rows.map((row) => row.map((cell) => this.escapeCsvCell(cell)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  private escapeCsvCell(value: string): string {
    const escaped = value.replace(/"/g, '""');
    return /[",\n]/.test(escaped) ? `"${escaped}"` : escaped;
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

  private annualizedReturnFromCashflows(finalValue: number, principal: number, annualContribution: number, years: number): number {
    if (years <= 0 || finalValue <= 0) return 0;

    const wholeYears = Math.floor(years);
    const frac = years - wholeYears;
    const tolerance = 1e-7;
    let lo = -0.99;
    let hi = 2.0;

    const fvAtRate = (rate: number): number => {
      let fv = principal * Math.pow(1 + rate, years);
      for (let k = 1; k <= wholeYears; k++) {
        fv += annualContribution * Math.pow(1 + rate, years - k);
      }
      if (frac > 0) {
        // Match backend behavior: prorated contribution added at end of fractional period.
        fv += annualContribution * frac;
      }
      return fv;
    };

    let fLo = fvAtRate(lo) - finalValue;
    let fHi = fvAtRate(hi) - finalValue;
    if (fLo === 0) return lo;
    if (fHi === 0) return hi;

    // If final value is outside bracket, return a direct CAGR on total invested as fallback.
    if (fLo * fHi > 0) {
      const totalInvested = principal + annualContribution * years;
      return Math.pow(finalValue / Math.max(totalInvested, 1e-9), 1 / years) - 1;
    }

    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const fMid = fvAtRate(mid) - finalValue;
      if (Math.abs(fMid) < tolerance) return mid;
      if (fLo * fMid <= 0) {
        hi = mid;
        fHi = fMid;
      } else {
        lo = mid;
        fLo = fMid;
      }
    }

    return (lo + hi) / 2;
  }

  async runSimulation() {
    if (!this.selectedFundId()) return;
    this.loading.set(true);
    this.compareResult.set(null);
    this.hasChart = false;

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

        // Compute performance metrics against total invested (principal + contributions).
        const prin = this.principal();
        const yearlyContribution = this.annualContribution();
        const years = this.years();
        const totalInvested = prin + (yearlyContribution * years);

        this.totalReturn.set((res.median_value - totalInvested) / totalInvested);
        this.annualRate.set(this.annualizedReturnFromCashflows(res.median_value, prin, yearlyContribution, years));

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

          const quantile = (sortedVals: number[], percentile: number): number => {
            const rank = (percentile / 100) * (sortedVals.length - 1);
            const lo = Math.floor(rank);
            const hi = Math.ceil(rank);
            if (lo === hi) return sortedVals[lo];
            const w = rank - lo;
            return sortedVals[lo] * (1 - w) + sortedVals[hi] * w;
          };

          const percentileSeries = fineX.map((x) => {
            const sortedVals = paths.map(path => interpolate(path, x)).sort((a, b) => a - b);
            return {
              p10: quantile(sortedVals, 10),
              p50: quantile(sortedVals, 50),
              p90: quantile(sortedVals, 90),
            };
          });

          const p10Series = percentileSeries.map((point) => point.p10);
          const p50Series = percentileSeries.map((point) => point.p50);
          const p90Series = percentileSeries.map((point) => point.p90);

          const bestSeries = fineX.map((x) => Math.max(...paths.map(path => interpolate(path, x))));
          const worstSeries = fineX.map((x) => Math.min(...paths.map(path => interpolate(path, x))));

          const gssBrown = '#8B6F47';
          const bandColor = 'rgba(139,111,71,0.18)';

          const rangeLowerTrace = {
            x: displayX,
            y: p10Series,
            type: 'scatter' as const,
            mode: 'lines' as const,
            line: { color: 'rgba(0,0,0,0)', width: 0 },
            hoverinfo: 'skip' as const,
            showlegend: false,
            visible: this.showRange(),
          };

          const rangeUpperTrace = {
            x: displayX,
            y: p90Series,
            customdata: displayX.map((_, i) => [floorDisplay[i], p10Series[i]]),
            type: 'scatter' as const,
            mode: 'lines' as const,
            line: { color: 'rgba(139,111,71,0.35)', width: 1 },
            fill: 'tonexty' as const,
            fillcolor: bandColor,
            hovertemplate: `${unitLabel} %{customdata[0]}<br>P10: $%{customdata[1]:,.0f}<br>P90: $%{y:,.0f}<extra></extra>`,
            showlegend: false,
            visible: this.showRange(),
          };

          const medianTrace = {
            x: displayX, y: p50Series, customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 3, dash: 'solid' },
            hovertemplate: `${unitLabel} %{customdata}<br>Median: $%{y:,.0f}<extra></extra>`,
            showlegend: false,
            visible: this.showMedian(),
          };

          const bestTrace = {
            x: displayX, y: bestSeries, customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 1.5, dash: 'dot' },
            hovertemplate: `${unitLabel} %{customdata}<br>Best: $%{y:,.0f}<extra></extra>`,
            showlegend: false,
            visible: this.showBestWorst(),
          };

          const worstTrace = {
            x: displayX, y: worstSeries, customdata: floorDisplay,
            type: 'scatter' as const, mode: 'lines' as const,
            line: { color: gssBrown, width: 1.5, dash: 'dot' },
            hovertemplate: `${unitLabel} %{customdata}<br>Worst: $%{y:,.0f}<extra></extra>`,
            showlegend: false,
            visible: this.showBestWorst(),
          };

          this.plotlyTraces = [...pathTraces, rangeLowerTrace, rangeUpperTrace, medianTrace, bestTrace, worstTrace];
          this.showMedian.set(true);
          this.showRange.set(true);
          this.showBestWorst.set(true);
          this.overlayTraceIndices = {
            rangeLower: this.pathTraceCount,
            rangeUpper: this.pathTraceCount + 1,
            median: this.pathTraceCount + 2,
            best: this.pathTraceCount + 3,
            worst: this.pathTraceCount + 4,
          };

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

  medianBadgeClassA(): string {
    const summary = this.compareResult()?.comparison_summary;
    const fundId = this.compareResult()?.fund_a.fund_id;
    if (!summary?.better_fund_id || !fundId) return 'text-[#00355f] dark:text-[#e8edf5]';
    return summary.better_fund_id === fundId
      ? 'text-emerald-600 dark:text-emerald-300'
      : 'text-red-600 dark:text-red-300';
  }

  medianBadgeClassB(): string {
    const summary = this.compareResult()?.comparison_summary;
    const fundId = this.compareResult()?.fund_b.fund_id;
    if (!summary?.better_fund_id || !fundId) return 'text-[#00355f] dark:text-[#e8edf5]';
    return summary.better_fund_id === fundId
      ? 'text-emerald-600 dark:text-emerald-300'
      : 'text-red-600 dark:text-red-300';
  }

  private buildCompareRequest(principalUSD: number, contributionUSD: number): CompareRequest {
    const baseParams = {
      principal: principalUSD,
      contribution: contributionUSD,
      years: this.years(),
      simulations: 5000,
    };

    if (this.syncInputs()) {
      return {
        fund_a_id: this.selectedFundId(),
        fund_b_id: this.selectedCompareFundId(),
        sync_inputs: true,
        common_params: baseParams,
      };
    }

    return {
      fund_a_id: this.selectedFundId(),
      fund_b_id: this.selectedCompareFundId(),
      sync_inputs: false,
      common_params: baseParams,
      fund_a_params: baseParams,
      fund_b_params: {
        principal: this.principalB(),
        contribution: this.annualContributionB(),
        years: this.yearsB(),
        simulations: 5000,
      },
    };
  }

  private buildCompareChart(compare: CompareResponse, yearsA: number, yearsB: number) {
    if (!compare.fund_a.simulation.median_path || !compare.fund_b.simulation.median_path) return;

    const unit = this.durationUnit();
    const unitMult = unit === 'months' ? 12 : unit === 'days' ? 365 : 1;
    const unitLabel = unit === 'months' ? 'Month' : unit === 'days' ? 'Day' : 'Year';

    const toX = (len: number, years: number) => {
      if (len <= 1) return [0];
      const step = years / (len - 1);
      return Array.from({ length: len }, (_, i) => Math.round(i * step * unitMult * 100) / 100);
    };

    const aMedian = compare.fund_a.simulation.median_path;
    const aP10 = compare.fund_a.simulation.percentile_10_path || [];
    const aP90 = compare.fund_a.simulation.percentile_90_path || [];

    const bMedian = compare.fund_b.simulation.median_path;
    const bP10 = compare.fund_b.simulation.percentile_10_path || [];
    const bP90 = compare.fund_b.simulation.percentile_90_path || [];

    const xA = toX(aMedian.length, yearsA);
    const xB = toX(bMedian.length, yearsB);

    const allValues = [
      ...aMedian,
      ...aP10,
      ...aP90,
      ...bMedian,
      ...bP10,
      ...bP90,
    ];
    const minY = Math.min(...allValues);
    const maxY = Math.max(...allValues);

    this.pathTraceCount = 0;
    this.pathTraceDefaultColors = [];
    this.pathTraceHighlightColors = [];
    this.overlayTraceIndices = { rangeLower: -1, rangeUpper: -1, median: -1, best: -1, worst: -1 };
    this.showMedian.set(true);
    this.showRange.set(true);

    this.plotlyTraces = [
      {
        x: xA,
        y: aP10,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: 'rgba(0,0,0,0)', width: 0 },
        hoverinfo: 'skip' as const,
        showlegend: false,
      },
      {
        x: xA,
        y: aP90,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: 'rgba(47,111,221,0.35)', width: 1 },
        fill: 'tonexty' as const,
        fillcolor: 'rgba(47,111,221,0.12)',
        name: `${compare.fund_a.ticker} P10-P90`,
        hovertemplate: `${compare.fund_a.ticker}<br>${unitLabel} %{x}<br>P10-P90: $%{y:,.0f}<extra></extra>`,
      },
      {
        x: xB,
        y: bP10,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: 'rgba(0,0,0,0)', width: 0 },
        hoverinfo: 'skip' as const,
        showlegend: false,
      },
      {
        x: xB,
        y: bP90,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: 'rgba(203,122,34,0.35)', width: 1 },
        fill: 'tonexty' as const,
        fillcolor: 'rgba(203,122,34,0.12)',
        name: `${compare.fund_b.ticker} P10-P90`,
        hovertemplate: `${compare.fund_b.ticker}<br>${unitLabel} %{x}<br>P10-P90: $%{y:,.0f}<extra></extra>`,
      },
      {
        x: xA,
        y: aMedian,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: '#2f6fdd', width: 3 },
        name: `${compare.fund_a.ticker} Median`,
        hovertemplate: `${compare.fund_a.ticker}<br>${unitLabel} %{x}<br>Median: $%{y:,.0f}<extra></extra>`,
      },
      {
        x: xB,
        y: bMedian,
        type: 'scatter' as const,
        mode: 'lines' as const,
        line: { color: '#cb7a22', width: 3 },
        name: `${compare.fund_b.ticker} Median`,
        hovertemplate: `${compare.fund_b.ticker}<br>${unitLabel} %{x}<br>Median: $%{y:,.0f}<extra></extra>`,
      },
    ];

    const maxDisplay = Math.max(yearsA, yearsB) * unitMult;
    this.plotlyLayout = {
      hovermode: 'closest',
      xaxis: { title: { text: unitLabel }, gridcolor: '#e2e8f0', range: [0, maxDisplay], minallowed: 0, maxallowed: maxDisplay },
      yaxis: {
        title: { text: 'Portfolio Value (USD)', standoff: 15 },
        tickprefix: '$',
        tickformat: ',.0f',
        gridcolor: '#e2e8f0',
        range: [minY, maxY],
        minallowed: minY,
        maxallowed: maxY,
        automargin: true,
      },
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      margin: { t: 10, r: 10, b: 40, l: 70 },
      showlegend: true,
      legend: { orientation: 'h', y: 1.12, x: 0 },
    };

    this.hasChart = true;
    setTimeout(() => this.renderChart('plotly-inline'), 0);
  }

  async runComparison() {
    if (!this.selectedFundId() || !this.selectedCompareFundId()) return;
    if (this.selectedFundId() === this.selectedCompareFundId()) return;

    this.loading.set(true);
    this.result.set(null);
    this.hasChart = false;

    let principalUSD = this.principal();
    let contributionUSD = this.annualContribution();

    try {
      if (this.principalCurrency() !== 'USD' || this.contributionCurrency() !== 'USD') {
        const rates = await this.getRates();
        principalUSD = this.toUSD(this.principal(), this.principalCurrency(), rates);
        contributionUSD = this.toUSD(this.annualContribution(), this.contributionCurrency(), rates);
      }

      const request = this.buildCompareRequest(principalUSD, contributionUSD);
      if (!this.syncInputs() && request.fund_b_params && (this.principalCurrency() !== 'USD' || this.contributionCurrency() !== 'USD')) {
        const rates = await this.getRates();
        request.fund_b_params.principal = this.toUSD(this.principalB(), this.principalCurrency(), rates);
        request.fund_b_params.contribution = this.toUSD(this.annualContributionB(), this.contributionCurrency(), rates);
      }

      this.api.compare(request).subscribe({
        next: (res) => {
          this.compareResult.set(res);
          this.loading.set(false);
          const yearsA = this.years();
          const yearsB = this.syncInputs() ? this.years() : this.yearsB();
          this.buildCompareChart(res, yearsA, yearsB);
        },
        error: (e) => {
          console.error(e);
          this.loading.set(false);
        }
      });
    } catch (e) {
      console.error('Failed to run compare request', e);
      this.loading.set(false);
    }
  }
}
