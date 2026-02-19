""" 
Backend REST API built with FastAPI 

Endpoints:
- GET /funds
- GET /calculate
"""


import math
from fastapi import FASTAPI, Query
import fastapi
from pydantic import BaseModel
from typing import List, Optional

app = FASTAPI(
    title="Mututal Fund Calculator API",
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