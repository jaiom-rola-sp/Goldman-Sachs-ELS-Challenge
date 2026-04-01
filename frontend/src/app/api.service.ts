import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface MutualFund {
  id: string;
  name: string;
  ticker: string;
  category: string;
  expected_return_rate: number;
  beta: number;
  expense_ratio: number;
}

export interface MonteCarloRequest {
  fund_id: string;
  principal: number;
  contribution: number;
  years: number;
  simulations?: number;
  target?: number;
}

export interface MonteCarloResponse {
  median_value: number;
  percentile_10: number;
  percentile_90: number;
  goal_probability?: number;
  paths?: number[][];
  final_values?: number[];
  percentile_10_path?: number[];
  median_path?: number[];
  percentile_90_path?: number[];
}

export interface CompareCommonParams {
  principal: number;
  contribution: number;
  years: number;
  simulations?: number;
  target?: number;
}

export interface CompareRequest {
  fund_a_id: string;
  fund_b_id: string;
  sync_inputs: boolean;
  common_params: CompareCommonParams;
  fund_a_params?: CompareCommonParams;
  fund_b_params?: CompareCommonParams;
}

export interface RiskMetrics {
  std_dev_final_value: number;
  annual_return_mean: number;
  annual_return_std: number;
  sharpe_ratio?: number;
}

export interface FeeImpact {
  expense_ratio: number;
  median_without_fees: number;
  median_with_fees: number;
  fee_cost: number;
}

export interface FundCompareResult {
  fund_id: string;
  fund_name: string;
  ticker: string;
  expected_return: number;
  volatility: number;
  expense_ratio: number;
  simulation: MonteCarloResponse;
  risk_metrics: RiskMetrics;
  fee_impact: FeeImpact;
}

export interface ComparisonSummary {
  median_difference: number;
  median_difference_pct: number;
  better_fund_id?: string;
  best_case_spread: number;
  worst_case_spread: number;
  sharpe_winner_id?: string;
  fee_cost_difference: number;
}

export interface CompareResponse {
  fund_a: FundCompareResult;
  fund_b: FundCompareResult;
  comparison_summary: ComparisonSummary;
}

export interface AIPortfolioRequest {
  tickers: string[];
  riskTolerance: number;
  years: number;
  initialInvestment: number;
}

export interface FundSnapshot {
  year: number;
  value: number;
}

export interface SaveInvestmentRequest {
  fund_ticker: string;
  fund_name: string;
  principal: number;
  annual_contribution: number;
  duration_years: number;
  expected_return_rate: number;
  projected_value: number;
  notes?: string;
  snapshots: FundSnapshot[];
}

export interface InvestmentRecord {
  id: string;
  fund_ticker: string;
  fund_name: string;
  principal: number;
  annual_contribution: number;
  duration_years: number;
  expected_return_rate: number;
  projected_value: number;
  notes?: string;
  created_at: string;
  snapshots: FundSnapshot[];
}

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private http = inject(HttpClient);
  private baseUrl = 'http://localhost:8000';

  getFunds(): Observable<MutualFund[]> {
    return this.http.get<MutualFund[]>(`${this.baseUrl}/funds`);
  }

  simulate(request: MonteCarloRequest): Observable<MonteCarloResponse> {
    return this.http.post<MonteCarloResponse>(`${this.baseUrl}/simulate`, request);
  }

  compare(request: CompareRequest): Observable<CompareResponse> {
    return this.http.post<CompareResponse>(`${this.baseUrl}/simulate/compare`, request);
  }

  getExchangeRates(): Observable<{ rates: Record<string, number> }> {
    return this.http.get<{ rates: Record<string, number> }>('https://open.er-api.com/v6/latest/USD');
  }

  aiPortfolio(request: AIPortfolioRequest): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/ai/portfolio`, request);
  }

  saveInvestment(request: SaveInvestmentRequest): Observable<InvestmentRecord> {
    return this.http.post<InvestmentRecord>(`${this.baseUrl}/api/investments`, request);
  }

  getInvestments(): Observable<InvestmentRecord[]> {
    return this.http.get<InvestmentRecord[]>(`${this.baseUrl}/api/investments`);
  }

  deleteInvestment(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/api/investments/${id}`);
  }
}
