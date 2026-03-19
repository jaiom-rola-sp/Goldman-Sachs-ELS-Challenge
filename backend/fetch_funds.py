"""
Run this script to fetch real mutual fund data from Yahoo Finance
and save it to funds.csv.

Usage:
    pip install yfinance
    python fetch_funds.py
"""

import csv
import yfinance as yf

TICKERS = [
    "VFIAX", # S&P 500 (Beta ~1.0)
    "UOPIX", # ProFunds UltraBULL 2x (High Beta ~2.0)
    "PRMTX", # T. Rowe Tech (High Beta ~1.3)
    "FCNTX", # Fidelity Contrafund (Beta ~1.1)
    "VWAHX", # Vanguard Muni Bonds (Low Beta ~0.1)
    "PRUFX", # T. Rowe Short-Term Bond (Very Low Beta ~0.0)
]

def fetch_fund(ticker: str, fund_id: str) -> dict:
    info = yf.Ticker(ticker).info
    return {
        "id": fund_id,
        "name": info.get("longName", ticker),
        "ticker": ticker,
        "category": info.get("category", "Unknown"),
        "expected_return_rate": info.get("threeYearAverageReturn", 0.0),
        "beta": info.get("beta3Year") or info.get("beta", 1.0),
    }

def main():
    funds = []
    for i, ticker in enumerate(TICKERS, start=1):
        print(f"Fetching {ticker}...")
        fund = fetch_fund(ticker, f"fund_{i}")
        funds.append(fund)
        print(f"  {fund['name']} | beta={fund['beta']} | return={fund['expected_return_rate']}")

    with open("data/funds.csv", "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["id", "name", "ticker", "category", "expected_return_rate", "beta"])
        writer.writeheader()
        writer.writerows(funds)

    print(f"\nSaved {len(funds)} funds to funds.csv")

if __name__ == "__main__":
    main()
