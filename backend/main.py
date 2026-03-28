# main.py

import math
import csv
import os
import random
from typing import List, Optional

import numpy as np
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# -----------------------
# App Initialization
# -----------------------
app = FastAPI(title="Mutual Fund Calculator API with Monte Carlo")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # For dev purposes
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------------
# Constants
# -----------------------
DATA_PATH = os.path.join(os.path.dirname(__file__), "data", "funds.csv")
RISK_FREE_RATE = 0.0425  # 10-year US Treasury yield
DEFAULT_EXPECTED_RETURN = 0.08  # Reasonable long-run equity baseline when data is missing
MIN_EXPECTED_RETURN = 0.01
MAX_EXPECTED_RETURN = 0.25
MIN_BETA = 0.2
MAX_BETA = 3.0

# -----------------------
# Data Models
# -----------------------
class MutualFund(BaseModel):
    id: str
    name: str
    ticker: str
    category: str
    expected_return_rate: float
    beta: float

class FutureValueResponse(BaseModel):
    adjusted_rate: float
    future_value: float

# Monte Carlo request & response models
class MonteCarloRequest(BaseModel):
    fund_id: str
    principal: float
    contribution: float = 0
    years: float
    simulations: int = 5000
    target: Optional[float] = None  # optional target for probability

class MonteCarloResponse(BaseModel):
    median_value: float
    percentile_10: float
    percentile_90: float
    goal_probability: Optional[float] = None
    paths: Optional[List[List[float]]] = None
    final_values: Optional[List[float]] = None

class CurrencyConvertRequest(BaseModel):
    amount: float
    from_currency: str
    to_currency: str

class CurrencyConvertResponse(BaseModel):
    amount: float
    from_currency: str
    to_currency: str
    converted_amount: float
    rate: float

# -----------------------
# Data Layer
# -----------------------
FUNDS: List[MutualFund] = []


def normalize_expected_return(raw_value: float) -> float:
    """Coerce missing/unreasonable expected returns into a realistic annual range."""
    if not math.isfinite(raw_value):
        return DEFAULT_EXPECTED_RETURN
    if raw_value <= 0:
        return DEFAULT_EXPECTED_RETURN
    return max(MIN_EXPECTED_RETURN, min(MAX_EXPECTED_RETURN, raw_value))


def normalize_beta(raw_value: float) -> float:
    """Keep beta in supported simulation range."""
    if not math.isfinite(raw_value):
        return 1.0
    return max(MIN_BETA, min(MAX_BETA, raw_value))

def load_funds():
    if not os.path.exists(DATA_PATH):
        raise FileNotFoundError(f"{DATA_PATH} not found. Run fetch_funds.py first.")
    with open(DATA_PATH, "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            FUNDS.append(MutualFund.model_construct(
                id=row["id"],
                name=row["name"],
                ticker=row["ticker"],
                category=row["category"],
                expected_return_rate=normalize_expected_return(float(row.get("expected_return_rate", 0.0))),
                beta=normalize_beta(float(row.get("beta", 1.0)))
            ))

load_funds()
FUNDS_BY_ID = {fund.id: fund for fund in FUNDS}

# -----------------------
# Helper Methods
# -----------------------
def capm_rate(beta: float, expected_return: float, risk_free: float = RISK_FREE_RATE) -> float:
    """Capital Asset Pricing Model"""
    return risk_free + beta * (expected_return - risk_free)

def calculate_future_value(principal: float, rate: float, years: int) -> float:
    """Continuous compounding FV = P * e^(r*t)"""
    return principal * math.exp(rate * years)

def simulate_portfolio(principal: float, contribution: float, years: float, expected_return: float,
                       volatility: float, simulations: int, target: Optional[float] = None) -> MonteCarloResponse:
    """Monte Carlo simulation for a single fund"""
    final_values = []
    paths = []
    whole_years = int(years)
    frac = years - whole_years

    for i in range(simulations):
        value = principal
        path = [value]
        for _ in range(whole_years):
            annual_return = random.normalvariate(expected_return, volatility)
            value = value * (1 + annual_return) + contribution
            path.append(value)
        if frac > 0:
            annual_return = random.normalvariate(expected_return, volatility)
            value = value * (1 + annual_return * frac) + contribution * frac
            path.append(value)
        final_values.append(value)
        if i < 100:  # Save first 100 paths for UI charting without crashing the browser
            paths.append(path)

    median_value = float(np.median(final_values))
    percentile_10 = float(np.percentile(final_values, 10))
    percentile_90 = float(np.percentile(final_values, 90))
    goal_probability = None
    if target is not None:
        goal_probability = float(np.mean(np.array(final_values) >= target))

    return MonteCarloResponse.model_construct(
        median_value=median_value,
        percentile_10=percentile_10,
        percentile_90=percentile_90,
        goal_probability=goal_probability,
        paths=paths,
        final_values=final_values
    )

# -----------------------
# Currency Rates (static, USD-based)
# -----------------------
EXCHANGE_RATES = {
    "USD": 1.0,
    "EUR": 0.92,
    "GBP": 0.79,
    "JPY": 149.50,
    "CAD": 1.36,
    "AUD": 1.53,
    "CHF": 0.90,
    "CNY": 7.24,
    "INR": 83.12,
    "MXN": 17.15,
    "BRL": 4.97,
    "SGD": 1.34,
    "HKD": 7.82,
    "NOK": 10.55,
    "SEK": 10.42,
}

# -----------------------
# Routes & Endpoints
# -----------------------
@app.get("/funds", response_model=List[MutualFund])
def get_funds(category: Optional[str] = Query(None)):
    """Return all funds, optionally filtered by category"""
    if category:
        filtered = [f for f in FUNDS if f.category.lower() == category.lower()]
        if not filtered:
            raise HTTPException(status_code=404, detail="No funds found in that category")
        return filtered
    return FUNDS

@app.get("/funds/{fund_id}", response_model=MutualFund)
def get_fund(fund_id: str):
    """Return a single fund by ID"""
    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")
    return fund

@app.get("/calculate", response_model=FutureValueResponse)
def get_future_value(
    fund_id: str = Query(...),
    principal: float = Query(..., gt=0),
    years: int = Query(..., gt=0, le=50)
):
    """CAPM-based future value calculation"""
    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")

    adjusted_rate = capm_rate(fund.beta, fund.expected_return_rate)
    future_value = calculate_future_value(principal, adjusted_rate, years)

    return FutureValueResponse.model_construct(adjusted_rate=adjusted_rate, future_value=future_value)

@app.post("/simulate", response_model=MonteCarloResponse)
def post_simulate(req: MonteCarloRequest):
    """Run Monte Carlo simulation"""
    fund = FUNDS_BY_ID.get(req.fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")

    # CAPM-adjusted rate used as expected return
    expected_return = capm_rate(fund.beta, fund.expected_return_rate)

    # Use fund beta as rough proxy for volatility (simplified)
    volatility = fund.beta * 0.15  # e.g., 15% market volatility scaled by beta

    result = simulate_portfolio(
        principal=req.principal,
        contribution=req.contribution,
        years=req.years,
        expected_return=expected_return,
        volatility=volatility,
        simulations=req.simulations,
        target=req.target
    )
    return result

@app.get("/currencies")
def get_currencies():
    """Return list of supported currency codes"""
    return {"currencies": sorted(EXCHANGE_RATES.keys())}

@app.post("/convert", response_model=CurrencyConvertResponse)
def convert_currency(req: CurrencyConvertRequest):
    """Convert an amount between two currencies"""
    from_cur = req.from_currency.upper()
    to_cur = req.to_currency.upper()

    if from_cur not in EXCHANGE_RATES:
        raise HTTPException(status_code=400, detail=f"Unsupported currency: {from_cur}")
    if to_cur not in EXCHANGE_RATES:
        raise HTTPException(status_code=400, detail=f"Unsupported currency: {to_cur}")

    rate = EXCHANGE_RATES[to_cur] / EXCHANGE_RATES[from_cur]
    converted = req.amount * rate

    return CurrencyConvertResponse(
        amount=req.amount,
        from_currency=from_cur,
        to_currency=to_cur,
        converted_amount=round(converted, 4),
        rate=round(rate, 6)
    )