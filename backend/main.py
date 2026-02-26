""" 
Backend REST API built with FastAPI 

Endpoints:
- GET /funds
- GET /calculate
"""


import math
from fastapi import FastAPI, Query, HTTPException
import fastapi
from pydantic import BaseModel
from typing import List, Optional

app = FastAPI(
    title="Mutual Fund Calculator API",
    description="Goldman Sachs Emerging Leaders Technical challenge",
    version="1.0.0"
)

"""
Data models
"""

class MutualFund(BaseModel):
    id: str
    name: str
    ticker: str
    category: str
    expected_return_rate: float
    beta: float

class FutureValueResponse(BaseModel):
    fund_name: str
    ticker: str
    principal: float
    years: int 
    risk_free_rate: float
    beta: float
    expected_return_rate: float
    adjusted_rate: float # r = risk_free_rate + beta * (expected_return_rate - risk_free_rate)
    future_value: float


'''
Mock dats for testing 
will replace with actival external API calls or database we will see
'''

RISK_FREE_RATE = 0.0425 # Current 10-year US Treasury yield (Update when changes)

FUNDS: List[MutualFund] = [
    MutualFund(
        id="fund_2",
        name="Vanguard 500 Index Fund",
        ticker="VFIAX",
        category="Large Blend",
        expected_return_rate=0.1050,
        beta=1.00
    ),
    MutualFund(
        id="fund_3",
        name="Fidelity Contrafund",
        ticker="FCNTX",
        category="Large Cap Growth",
        expected_return_rate=0.1180,
        beta=1.08
    ),
    MutualFund(
        id="fund_4",
        name="American Funds Bond Fund of America",
        ticker="ABNDX",
        category="Intermediate Core Bond",
        expected_return_rate=0.0480,
        beta=0.25
    ),
    MutualFund(
        id="fund_5",
        name="T. Rowe Price Small Cap Stock Fund",
        ticker="OTCFX",
        category="Small Cap Blend",
        expected_return_rate=0.1320,
        beta=1.35
    ),
    MutualFund(
        id="fund_6",
        name="Dodge & Cox International Stock Fund",
        ticker="DODFX",
        category="Foreign Large Blend",
        expected_return_rate=0.0920,
        beta=0.90
    ),
]

FUNDS_BY_ID = {f.id for f in FUNDS}

'''
HELPER METHODS
'''

def calculate_future_value(principal:float, rate: float, years: int) -> float:
    """
    Continuous compounding: FV = P * e^(r * t)
    Where r = risk_free_rate + beta * (expected_return - risk_free_rate)  [CAPM]
    """
    return principal * math.exp(rate * years)

def capm_rate(beta: float, expected_return: float, risk_free: float) -> float:
    """ Capital Asset Princing Model adjusted rate"""
    return risk_free + beta * (expected_return - risk_free)

"""
Routes
"""

def root():
    return {"message": "Mutual Fund Calculator API is running ...."}

@app.get("/funds", response_model = List[MutualFund], summary = "Get all mutual funds")
def get_finds(category: Optional[str] = Query(None, description = "Filter by fund category")):
    """
    Returns the list of available mututal funds.
    Optionally filter by category (e.g. 'Large Cap Growth')."""

    if category: 
        filtered = [f for f in FUNDS if f.category.lower() == category.lower()]
        if not filtered:
            raise HTTPException(status_code = 404, detail = f"No funds found for category: {category}")
        return filtered
    return FUNDS

@app.get("/calculate", repsponse_model = FutureValueResponse, summary = "Calculate future investment value")
def get_future_Value(
    fund_id: str = Query(..., description = "Fund ID from/ funds endpoint"),
    principal: float = Query(..., gt = 0, description = "Initial investment amount in USD"),
    years: int = Query(..., gt = 0, le=50, description= "Investment time horizon in years"),
    ):
    """
    Calculates the future value of an investment using continous compounding.
    
    Formula: FV = P * e^(r*t)
    Where r = risk_free_rate + beta * (expected_return - risk_free_rate)  [CAPM]
    """

    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code = 404, detail = f"Fund with ID {fund_id} not found")
    
    r = capm_rate(fund.beta, fund.expected_return_rate, RISK_FREE_RATE)
    fv = calculate_future_value(principal, r, years)

    return FutureValueResponse(
        fund_name = fund.name,
        ticker = fund.ticker,
        principal = principal,
        years = years,
        risk_free_rate = RISK_FREE_RATE,
        beta = fund.beta,
        expected_return_rate = fund.expected_return_rate,
        adjusted_rate = round(r, 6), # Round to 6 decimal places for clarity
        future_value = round(fv, 2) # Round to 2 decimal places for currency format
    )

@app.get("/funds/{fund_id}", response_model = MutualFund, summary = "Get a single fund by ID")
def get_fund_by_id(fund_id: str):
    """ Returns details for a single mutual fund"""
    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code = 404, detail = f"Fund with ID {fund_id} not found")
    return fund

