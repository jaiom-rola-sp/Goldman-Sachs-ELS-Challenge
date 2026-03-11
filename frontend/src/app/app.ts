import { Component, signal, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { provideHttpClient } from '@angular/common/http';
import { InvestmentService, MutualFund, FutureValueResponse } from './services/investment.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  protected readonly title = signal('WealthWise');
  
  funds: MutualFund[] = [];
  selectedFundId: string = '';
  selectedFund: MutualFund | null = null;
  principal: number = 10000; // Stored in USD for API
  years: number = 10;
  result: FutureValueResponse | null = null;
  isLoading: boolean = false;
  errorMessage: string = '';

  // Currency conversion
  selectedCurrency = 'USD';
  displayAmount = 10000;
  currencies: { code: string; name: string; rate: number }[] = [
    { code: 'USD', name: 'US Dollar', rate: 1 },
    { code: 'EUR', name: 'Euro', rate: 0.92 },
    { code: 'GBP', name: 'British Pound', rate: 0.79 },
    { code: 'CAD', name: 'Canadian Dollar', rate: 1.36 },
    { code: 'AUD', name: 'Australian Dollar', rate: 1.53 },
  ];
  showLearnMore = false;
  rule72Result: number | null = null;

  constructor(private investmentService: InvestmentService) {}

  ngOnInit() {
    this.loadFunds();
  }

  loadFunds() {
    this.investmentService.getFunds().subscribe({
      next: (funds) => {
        this.funds = funds;
      },
      error: (error) => {
        console.error('Error loading funds:', error);
        this.errorMessage = 'Failed to load mutual funds. Please ensure the backend server is running on http://localhost:8000';
      }
    });
  }

  onFundChange() {
    this.selectedFund = this.funds.find(f => f.id === this.selectedFundId) || null;
    this.errorMessage = '';
  }

  get currentRate(): number {
    return this.currencies.find(c => c.code === this.selectedCurrency)?.rate ?? 1;
  }

  get principalUsd(): number {
    return this.displayAmount / this.currentRate;
  }

  onDisplayAmountChange() {
    this.principal = this.principalUsd;
  }

  onCurrencyChange() {
    this.principal = this.principalUsd;
  }

  formatInCurrency(value: number): string {
    const formatted = (value * this.currentRate).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const symbols: Record<string, string> = {
      USD: '$', EUR: '€', GBP: '£', CAD: 'C$', AUD: 'A$',
    };
    return (symbols[this.selectedCurrency] ?? '$') + formatted;
  }

  calculateRule72() {
    if (!this.result) return null;
    const rate = this.result.adjusted_rate * 100;
    return rate > 0 ? (72 / rate).toFixed(1) : null;
  }

  /** Investment quality: 1-5 stars, green/yellow/red based on projected ROI and rate */
  getInvestmentRating(): { stars: number; level: 'high' | 'medium' | 'low'; label: string; color: string } | null {
    if (!this.result) return null;
    const roi = (this.result.future_value / this.result.principal - 1) * 100;
    const rate = this.result.adjusted_rate * 100;
    let stars: number;
    let level: 'high' | 'medium' | 'low';
    let label: string;
    let color: string;
    if (roi >= 80 || rate >= 7) {
      stars = 5;
      level = 'high';
      label = 'Strong growth potential';
      color = 'emerald';
    } else if (roi >= 50 || rate >= 5) {
      stars = 4;
      level = 'high';
      label = 'Good growth potential';
      color = 'emerald';
    } else if (roi >= 25 || rate >= 4) {
      stars = 3;
      level = 'medium';
      label = 'Moderate growth potential';
      color = 'amber';
    } else if (roi >= 10 || rate >= 2) {
      stars = 2;
      level = 'medium';
      label = 'Modest growth potential';
      color = 'amber';
    } else {
      stars = 1;
      level = 'low';
      label = 'Lower growth potential';
      color = 'red';
    }
    return { stars, level, label, color };
  }

  calculate() {
    const amount = this.principalUsd;
    if (!this.selectedFundId || !amount || !this.years) {
      this.errorMessage = 'Please fill in all fields';
      return;
    }

    if (amount <= 0) {
      this.errorMessage = 'Investment amount must be greater than 0';
      return;
    }

    if (this.years <= 0 || this.years > 50) {
      this.errorMessage = 'Time horizon must be between 1 and 50 years';
      return;
    }

    this.isLoading = true;
    this.errorMessage = '';
    this.result = null;

    this.investmentService.calculateFutureValue(this.selectedFundId, amount, this.years).subscribe({
      next: (response) => {
        this.result = response;
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error calculating future value:', error);
        this.errorMessage = 'Failed to calculate future value. Please try again.';
        this.isLoading = false;
      }
    });
  }
}
