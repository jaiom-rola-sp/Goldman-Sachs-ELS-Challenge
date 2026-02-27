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
  protected readonly title = signal('Goldman Sachs Investment Calculator');
  
  funds: MutualFund[] = [];
  selectedFundId: string = '';
  selectedFund: MutualFund | null = null;
  principal: number = 10000;
  years: number = 10;
  result: FutureValueResponse | null = null;
  isLoading: boolean = false;
  errorMessage: string = '';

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

  calculate() {
    if (!this.selectedFundId || !this.principal || !this.years) {
      this.errorMessage = 'Please fill in all fields';
      return;
    }

    if (this.principal <= 0) {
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

    this.investmentService.calculateFutureValue(this.selectedFundId, this.principal, this.years).subscribe({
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
