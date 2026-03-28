"""
Run this script to fetch real mutual fund data from Yahoo Finance
and save it to funds.csv.

Usage:
    pip install yfinance
    python fetch_funds.py
"""

import csv
import yfinance as yf

MIN_BETA = 0.2
MAX_BETA = 3.0
DEFAULT_EXPENSE_RATIO = 0.009

TICKERS = [
    "VFIAX", # S&P 500 (Beta ~1.0)
    "UOPIX", # ProFunds UltraNASDAQ-100 (High Beta)
    "PRMTX", # T. Rowe Tech (High Beta ~1.3)
    "FCNTX", # Fidelity Contrafund (Beta ~1.1)
    "VWAHX", # Vanguard High-Yield Tax-Exempt
    "PRUFX", # T. Rowe Price Growth Stock
    "VTSAX", # Vanguard Total Stock Market
    "AEPGX", # American Funds EuroPacific Growth
    "TRBCX", # T. Rowe Price Blue Chip Growth
    "FOCPX", # Fidelity OTC Portfolio
    "VWELX", # Vanguard Wellington Fund
    "VWINX", # Vanguard Wellesley Income
    "FSELX", # Fidelity Select Semiconductors
    "SFTIX", # Columbia Seligman Tech & Info
    "RPMGX", # T. Rowe Price Mid-Cap Growth
]


def normalize_beta(raw_beta: float) -> float:
    if raw_beta is None:
        return 1.0
    return max(MIN_BETA, min(MAX_BETA, float(raw_beta)))

def fetch_fund(ticker: str, fund_id: str) -> dict:
    info = yf.Ticker(ticker).info
    raw_beta = info.get("beta3Year") or info.get("beta") or 1.0
    expense_ratio = info.get("annualReportExpenseRatio")
    if expense_ratio is None:
        expense_ratio = info.get("netExpenseRatio")
    if expense_ratio is None:
        expense_ratio = DEFAULT_EXPENSE_RATIO
    return {
        "id": fund_id,
        "name": info.get("longName", ticker),
        "ticker": ticker,
        "category": info.get("category", "Unknown"),
        "expected_return_rate": info.get("threeYearAverageReturn", 0.0),
        "beta": normalize_beta(raw_beta),
        "expense_ratio": float(expense_ratio),
    }

def main():
    funds = []
    for i, ticker in enumerate(TICKERS, start=1):
        print(f"Fetching {ticker}...")
        fund = fetch_fund(ticker, f"fund_{i}")
        funds.append(fund)
        print(
            f"  {fund['name']} | beta={fund['beta']} | return={fund['expected_return_rate']} | "
            f"expense={fund['expense_ratio']}"
        )

    with open("data/funds.csv", "w", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["id", "name", "ticker", "category", "expected_return_rate", "beta", "expense_ratio"],
        )
        writer.writeheader()
        writer.writerows(funds)

    print(f"\nSaved {len(funds)} funds to funds.csv")

if __name__ == "__main__":
    main()
