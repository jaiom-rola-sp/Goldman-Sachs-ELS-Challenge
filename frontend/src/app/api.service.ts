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

  getExchangeRates(): Observable<{ rates: Record<string, number> }> {
    return this.http.get<{ rates: Record<string, number> }>('https://open.er-api.com/v6/latest/USD');
  }
}
