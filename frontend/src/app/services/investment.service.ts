import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface MutualFund {
  id: string;
  name: string;
  ticker: string;
  category: string;
  expected_return_rate: number;
  beta: number;
}

export interface FutureValueResponse {
  fund_name: string;
  ticker: string;
  principal: number;
  years: number;
  risk_free_rate: number;
  beta: number;
  expected_return_rate: number;
  adjusted_rate: number;
  future_value: number;
}

@Injectable({
  providedIn: 'root'
})
export class InvestmentService {
  private apiUrl = 'http://localhost:8000';

  constructor(private http: HttpClient) {}

  getFunds(category?: string): Observable<MutualFund[]> {
    let params = new HttpParams();
    if (category) {
      params = params.set('category', category);
    }
    return this.http.get<MutualFund[]>(`${this.apiUrl}/funds`, { params });
  }

  getFundById(fundId: string): Observable<MutualFund> {
    return this.http.get<MutualFund>(`${this.apiUrl}/funds/${fundId}`);
  }

  calculateFutureValue(
    fundId: string,
    principal: number,
    years: number
  ): Observable<FutureValueResponse> {
    const params = new HttpParams()
      .set('fund_id', fundId)
      .set('principal', principal.toString())
      .set('years', years.toString());
    
    return this.http.get<FutureValueResponse>(`${this.apiUrl}/calculate`, { params });
  }
}
