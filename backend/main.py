# main.py

import csv
import datetime
import json
import math
import os
import random
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import Column, DateTime, Float, ForeignKey, String, Text, desc
from sqlalchemy.orm import DeclarativeBase, Session, relationship

# Load .env file manually (no python-dotenv dependency needed)
_env_path = Path(__file__).parent / ".env"
if _env_path.exists():
    for _line in _env_path.read_text().splitlines():
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            _value = _v.strip()
            if len(_value) >= 2 and _value[0] == _value[-1] and _value[0] in {"'", '"'}:
                _value = _value[1:-1]
            os.environ[_k.strip()] = _value

import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# -----------------------
# App Initialization
# -----------------------
app = FastAPI(title="Mutual Fund Calculator API with Monte Carlo")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For dev purposes
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------------
# Database Setup  (engine + session come from db.py)
# -----------------------
from db import engine, get_db


class Base(DeclarativeBase):
    pass


class InvestmentRecord(Base):
    __tablename__ = "investments"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    fund_ticker = Column(String(20), nullable=False)
    fund_name = Column(String(200), nullable=False)
    principal = Column(Float, nullable=False)
    annual_contribution = Column(Float, nullable=False, default=0.0)
    duration_years = Column(Float, nullable=False)
    expected_return_rate = Column(Float, nullable=False)
    projected_value = Column(Float, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))
    snapshots = relationship("FundSnapshot", back_populates="investment", cascade="all, delete-orphan")
    user = relationship("User", back_populates="investments")


class FundSnapshot(Base):
    __tablename__ = "fund_snapshots"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    investment_id = Column(String(36), ForeignKey("investments.id", ondelete="CASCADE"), nullable=False)
    year = Column(Float, nullable=False)
    value = Column(Float, nullable=False)
    investment = relationship("InvestmentRecord", back_populates="snapshots")


Base.metadata.create_all(bind=engine)


# -----------------------
# Auth Setup
# -----------------------
SECRET_KEY = os.environ.get("SECRET_KEY", "change-me-in-production-please")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 24

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))
    investments = relationship("InvestmentRecord", back_populates="user", cascade="all, delete-orphan")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_token(user_id: str, email: str) -> str:
    expire = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    return jwt.encode({"sub": user_id, "email": email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if not user_id:
            raise credentials_error
    except JWTError:
        raise credentials_error
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise credentials_error
    return user


# -----------------------
# Constants
# -----------------------
DATA_PATH = os.path.join(os.path.dirname(__file__), "data", "funds.csv")
RISK_FREE_RATE = 0.0425  # 10-year US Treasury yield
MARKET_RETURN = 0.10    # Long-run equity market return assumption
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash-lite")
DEFAULT_EXPECTED_RETURN = 0.08  # Reasonable long-run equity baseline when data is missing
MIN_EXPECTED_RETURN = 0.01
MAX_EXPECTED_RETURN = 0.25
MIN_BETA = 0.2
MAX_BETA = 3.0
DEFAULT_EXPENSE_RATIO = 0.009
MIN_EXPENSE_RATIO = 0.0
MAX_EXPENSE_RATIO = 0.03

# Fallback values used when expense ratio data is missing from CSV.
EXPENSE_RATIO_BY_TICKER = {
    "VFIAX": 0.0004,
    "UOPIX": 0.0150,
    "PRMTX": 0.0079,
    "FCNTX": 0.0086,
    "VWAHX": 0.0017,
    "PRUFX": 0.0069,
    "VTSAX": 0.0004,
    "AEPGX": 0.0084,
    "TRBCX": 0.0069,
    "FOCPX": 0.0070,
    "VWELX": 0.0025,
    "VWINX": 0.0023,
    "FSELX": 0.0067,
    "SFTIX": 0.0104,
    "RPMGX": 0.0076,
}


# -----------------------
# Data Models
# -----------------------
class RegisterRequest(BaseModel):
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    email: str


class SnapshotIn(BaseModel):
    year: float
    value: float


class SaveInvestmentRequest(BaseModel):
    fund_ticker: str
    fund_name: str
    principal: float
    annual_contribution: float = 0.0
    duration_years: float
    expected_return_rate: float
    projected_value: float
    notes: Optional[str] = None
    snapshots: List[SnapshotIn] = []


class SnapshotOut(BaseModel):
    year: float
    value: float


class InvestmentResponse(BaseModel):
    id: str
    fund_ticker: str
    fund_name: str
    principal: float
    annual_contribution: float
    duration_years: float
    expected_return_rate: float
    projected_value: float
    notes: Optional[str]
    created_at: str
    snapshots: List[SnapshotOut] = []


class MutualFund(BaseModel):
    id: str
    name: str
    ticker: str
    category: str
    expected_return_rate: float
    beta: float
    expense_ratio: float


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


class CompareCommonParams(BaseModel):
    principal: float
    contribution: float = 0
    years: float
    simulations: int = 5000
    target: Optional[float] = None


class CompareRequest(BaseModel):
    fund_a_id: str
    fund_b_id: str
    sync_inputs: bool = True
    common_params: CompareCommonParams
    fund_a_params: Optional[CompareCommonParams] = None
    fund_b_params: Optional[CompareCommonParams] = None


class MonteCarloResponse(BaseModel):
    median_value: float
    percentile_10: float
    percentile_90: float
    goal_probability: Optional[float] = None
    paths: Optional[List[List[float]]] = None
    final_values: Optional[List[float]] = None
    percentile_10_path: Optional[List[float]] = None
    median_path: Optional[List[float]] = None
    percentile_90_path: Optional[List[float]] = None


class RiskMetrics(BaseModel):
    std_dev_final_value: float
    annual_return_mean: float
    annual_return_std: float
    sharpe_ratio: Optional[float] = None


class FeeImpact(BaseModel):
    expense_ratio: float
    median_without_fees: float
    median_with_fees: float
    fee_cost: float


class FundCompareResult(BaseModel):
    fund_id: str
    fund_name: str
    ticker: str
    expected_return: float
    volatility: float
    expense_ratio: float
    simulation: MonteCarloResponse
    risk_metrics: RiskMetrics
    fee_impact: FeeImpact


class ComparisonSummary(BaseModel):
    median_difference: float
    median_difference_pct: float
    better_fund_id: Optional[str] = None
    best_case_spread: float
    worst_case_spread: float
    sharpe_winner_id: Optional[str] = None
    fee_cost_difference: float


class CompareResponse(BaseModel):
    fund_a: FundCompareResult
    fund_b: FundCompareResult
    comparison_summary: ComparisonSummary


class AIPortfolioRequest(BaseModel):
    tickers: List[str]
    riskTolerance: int
    years: int
    initialInvestment: float
    geminiApiKey: Optional[str] = None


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


def normalize_expense_ratio(raw_value: float) -> float:
    """Normalize annual expense ratio to a decimal range (e.g., 0.005 = 0.5%)."""
    if not math.isfinite(raw_value):
        return DEFAULT_EXPENSE_RATIO
    value = float(raw_value)
    if value < 0:
        return DEFAULT_EXPENSE_RATIO
    if value > 1:
        # Support CSV values expressed as percentages like 0.40 or 1.25.
        value = value / 100.0
    return max(MIN_EXPENSE_RATIO, min(MAX_EXPENSE_RATIO, value))


def load_funds():
    if not os.path.exists(DATA_PATH):
        raise FileNotFoundError(f"{DATA_PATH} not found. Run fetch_funds.py first.")
    with open(DATA_PATH, "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ticker = row["ticker"]
            expense_raw = float(row.get("expense_ratio", EXPENSE_RATIO_BY_TICKER.get(ticker, DEFAULT_EXPENSE_RATIO)))
            FUNDS.append(
                MutualFund.model_construct(
                    id=row["id"],
                    name=row["name"],
                    ticker=ticker,
                    category=row["category"],
                    expected_return_rate=normalize_expected_return(float(row.get("expected_return_rate", 0.0))),
                    beta=normalize_beta(float(row.get("beta", 1.0))),
                    expense_ratio=normalize_expense_ratio(expense_raw),
                )
            )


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


def simulate_portfolio(
    principal: float,
    contribution: float,
    years: float,
    expected_return: float,
    volatility: float,
    simulations: int,
    target: Optional[float] = None,
) -> MonteCarloResponse:
    """Monte Carlo simulation for a single fund."""
    final_values = []
    paths = []
    whole_years = int(years)
    frac = years - whole_years
    step_count = whole_years + (1 if frac > 0 else 0)
    path_buckets: List[List[float]] = [[] for _ in range(step_count + 1)]

    for i in range(simulations):
        value = principal
        path = [value]
        path_buckets[0].append(value)

        for _ in range(whole_years):
            annual_return = random.normalvariate(expected_return, volatility)
            value = value * (1 + annual_return) + contribution
            path.append(value)
            path_buckets[len(path) - 1].append(value)

        if frac > 0:
            annual_return = random.normalvariate(expected_return, volatility)
            value = value * (1 + annual_return * frac) + contribution * frac
            path.append(value)
            path_buckets[len(path) - 1].append(value)

        final_values.append(value)
        if i < 100:  # Save first 100 paths for UI charting without crashing the browser
            paths.append(path)

    median_value = float(np.median(final_values))
    percentile_10 = float(np.percentile(final_values, 10))
    percentile_90 = float(np.percentile(final_values, 90))
    goal_probability = None
    if target is not None:
        goal_probability = float(np.mean(np.array(final_values) >= target))

    percentile_10_path = [float(np.percentile(bucket, 10)) for bucket in path_buckets]
    median_path = [float(np.percentile(bucket, 50)) for bucket in path_buckets]
    percentile_90_path = [float(np.percentile(bucket, 90)) for bucket in path_buckets]

    return MonteCarloResponse.model_construct(
        median_value=median_value,
        percentile_10=percentile_10,
        percentile_90=percentile_90,
        goal_probability=goal_probability,
        paths=paths,
        final_values=final_values,
        percentile_10_path=percentile_10_path,
        median_path=median_path,
        percentile_90_path=percentile_90_path,
    )


def build_fund_simulation(fund: MutualFund, params: CompareCommonParams) -> FundCompareResult:
    gross_expected_return = capm_rate(fund.beta, fund.expected_return_rate)
    net_expected_return = gross_expected_return - fund.expense_ratio
    volatility = fund.beta * 0.15

    simulation = simulate_portfolio(
        principal=params.principal,
        contribution=params.contribution,
        years=params.years,
        expected_return=net_expected_return,
        volatility=volatility,
        simulations=params.simulations,
        target=params.target,
    )

    no_fee_simulation = simulate_portfolio(
        principal=params.principal,
        contribution=params.contribution,
        years=params.years,
        expected_return=gross_expected_return,
        volatility=volatility,
        simulations=params.simulations,
        target=params.target,
    )

    total_invested = max(params.principal + (params.contribution * params.years), 1e-9)
    if params.years > 0:
        annualized_returns = [
            (max(v, 1e-9) / total_invested) ** (1 / params.years) - 1 for v in (simulation.final_values or [])
        ]
    else:
        annualized_returns = [0.0 for _ in (simulation.final_values or [])]

    annual_return_mean = float(np.mean(annualized_returns)) if annualized_returns else 0.0
    annual_return_std = float(np.std(annualized_returns)) if annualized_returns else 0.0
    sharpe_ratio = None
    if annual_return_std > 1e-12:
        sharpe_ratio = float((annual_return_mean - RISK_FREE_RATE) / annual_return_std)

    risk_metrics = RiskMetrics.model_construct(
        std_dev_final_value=float(np.std(simulation.final_values or [0.0])),
        annual_return_mean=annual_return_mean,
        annual_return_std=annual_return_std,
        sharpe_ratio=sharpe_ratio,
    )

    fee_impact = FeeImpact.model_construct(
        expense_ratio=fund.expense_ratio,
        median_without_fees=float(no_fee_simulation.median_value),
        median_with_fees=float(simulation.median_value),
        fee_cost=float(max(no_fee_simulation.median_value - simulation.median_value, 0.0)),
    )

    return FundCompareResult.model_construct(
        fund_id=fund.id,
        fund_name=fund.name,
        ticker=fund.ticker,
        expected_return=net_expected_return,
        volatility=volatility,
        expense_ratio=fund.expense_ratio,
        simulation=simulation,
        risk_metrics=risk_metrics,
        fee_impact=fee_impact,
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
    """Return all funds, optionally filtered by category."""
    if category:
        filtered = [f for f in FUNDS if f.category.lower() == category.lower()]
        if not filtered:
            raise HTTPException(status_code=404, detail="No funds found in that category")
        return filtered
    return FUNDS


@app.get("/funds/{fund_id}", response_model=MutualFund)
def get_fund(fund_id: str):
    """Return a single fund by ID."""
    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")
    return fund


@app.get("/calculate", response_model=FutureValueResponse)
def get_future_value(
    fund_id: str = Query(...),
    principal: float = Query(..., gt=0),
    years: int = Query(..., gt=0, le=50),
):
    """CAPM-based future value calculation."""
    fund = FUNDS_BY_ID.get(fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")

    adjusted_rate = capm_rate(fund.beta, fund.expected_return_rate)
    future_value = calculate_future_value(principal, adjusted_rate, years)

    return FutureValueResponse.model_construct(adjusted_rate=adjusted_rate, future_value=future_value)


@app.post("/simulate", response_model=MonteCarloResponse)
def post_simulate(req: MonteCarloRequest):
    """Run Monte Carlo simulation."""
    fund = FUNDS_BY_ID.get(req.fund_id)
    if not fund:
        raise HTTPException(status_code=404, detail="Fund not found")

    # CAPM-adjusted rate net of fund fee.
    expected_return = capm_rate(fund.beta, fund.expected_return_rate) - fund.expense_ratio

    # Use fund beta as rough proxy for volatility (simplified)
    volatility = fund.beta * 0.15  # e.g., 15% market volatility scaled by beta

    result = simulate_portfolio(
        principal=req.principal,
        contribution=req.contribution,
        years=req.years,
        expected_return=expected_return,
        volatility=volatility,
        simulations=req.simulations,
        target=req.target,
    )
    return result


@app.post("/simulate/compare", response_model=CompareResponse)
def compare_funds(req: CompareRequest):
    fund_a = FUNDS_BY_ID.get(req.fund_a_id)
    fund_b = FUNDS_BY_ID.get(req.fund_b_id)
    if not fund_a or not fund_b:
        raise HTTPException(status_code=404, detail="One or both funds not found")

    params_a = req.common_params if req.sync_inputs or req.fund_a_params is None else req.fund_a_params
    params_b = req.common_params if req.sync_inputs or req.fund_b_params is None else req.fund_b_params

    if params_a.principal <= 0 or params_b.principal <= 0:
        raise HTTPException(status_code=400, detail="Principal must be greater than 0")
    if params_a.years <= 0 or params_b.years <= 0:
        raise HTTPException(status_code=400, detail="Years must be greater than 0")
    if params_a.simulations <= 0 or params_b.simulations <= 0:
        raise HTTPException(status_code=400, detail="Simulations must be greater than 0")

    result_a = build_fund_simulation(fund_a, params_a)
    result_b = build_fund_simulation(fund_b, params_b)

    median_diff = result_a.simulation.median_value - result_b.simulation.median_value
    median_diff_pct = 0.0
    if abs(result_b.simulation.median_value) > 1e-9:
        median_diff_pct = median_diff / result_b.simulation.median_value

    better_fund = None
    if abs(median_diff) > 1e-6:
        better_fund = result_a.fund_id if median_diff > 0 else result_b.fund_id

    sharpe_winner = None
    sharpe_a = result_a.risk_metrics.sharpe_ratio
    sharpe_b = result_b.risk_metrics.sharpe_ratio
    if sharpe_a is not None and sharpe_b is not None and abs(sharpe_a - sharpe_b) > 1e-9:
        sharpe_winner = result_a.fund_id if sharpe_a > sharpe_b else result_b.fund_id

    summary = ComparisonSummary.model_construct(
        median_difference=float(median_diff),
        median_difference_pct=float(median_diff_pct),
        better_fund_id=better_fund,
        best_case_spread=float(result_a.simulation.percentile_90 - result_b.simulation.percentile_90),
        worst_case_spread=float(result_a.simulation.percentile_10 - result_b.simulation.percentile_10),
        sharpe_winner_id=sharpe_winner,
        fee_cost_difference=float(result_a.fee_impact.fee_cost - result_b.fee_impact.fee_cost),
    )

    return CompareResponse.model_construct(
        fund_a=result_a,
        fund_b=result_b,
        comparison_summary=summary,
    )


@app.get("/currencies")
def get_currencies():
    """Return list of supported currency codes."""
    return {"currencies": sorted(EXCHANGE_RATES.keys())}


@app.post("/convert", response_model=CurrencyConvertResponse)
def convert_currency(req: CurrencyConvertRequest):
    """Convert an amount between two currencies."""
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
        rate=round(rate, 6),
    )


# -----------------------
# AI Portfolio Optimizer
# -----------------------
@app.post("/api/ai/portfolio")
def ai_portfolio(request: AIPortfolioRequest) -> Dict[str, Any]:
    api_key = request.geminiApiKey or GEMINI_API_KEY
    if not api_key:
        raise HTTPException(status_code=500, detail="No Gemini API key provided. Enter one in the AI Optimizer tab or set GEMINI_API_KEY in backend/.env.")
    if not request.tickers:
        raise HTTPException(status_code=400, detail="At least one ticker is required.")

    # Fetch beta for each ticker (Newton Analytics → stored data → default)
    fund_data: List[Dict[str, Any]] = []
    for ticker in request.tickers:
        beta: Optional[float] = None

        try:
            url = (
                f"https://api.newtonanalytics.com/stock-beta/"
                f"?ticker={ticker}&index=%5EGSPC&interval=1mo&observations=12"
            )
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                data = json.loads(resp.read().decode())
                beta_val = data.get("data")
                if beta_val is not None:
                    beta = float(beta_val)
        except Exception:
            pass

        if beta is None:
            for fund in FUNDS:
                if fund.ticker == ticker:
                    beta = fund.beta
                    break

        if beta is None:
            beta = 1.0

        beta = max(MIN_BETA, min(MAX_BETA, beta))
        capm_return = RISK_FREE_RATE + beta * (MARKET_RETURN - RISK_FREE_RATE)
        fund_data.append({
            "ticker": ticker,
            "beta": round(beta, 3),
            "capm_return": capm_return,
        })

    # Compute baselines before building the prompt
    capm_map = {fd["ticker"]: fd["capm_return"] for fd in fund_data}
    equal_weight_return = sum(fd["capm_return"] for fd in fund_data) / len(fund_data)
    n_years = request.years
    principal = request.initialInvestment

    # Sort funds by CAPM return descending so the prompt makes ranking explicit
    fund_data_sorted = sorted(fund_data, key=lambda fd: fd["capm_return"], reverse=True)
    fund_lines = "\n".join(
        f"{i+1}. {fd['ticker']}: CAPM return={fd['capm_return'] * 100:.2f}%, beta={fd['beta']}"
        for i, fd in enumerate(fund_data_sorted)
    )

    # Compute rank-based concentration hint for the prompt
    risk = request.riskTolerance
    top_n = max(1, len(fund_data_sorted) // 2)  # concentrate in top half by default
    concentration = "heavily" if risk >= 7 else "moderately" if risk >= 4 else "mildly"

    prompt = (
        "You are a quantitative portfolio optimizer. Your ONLY objective is to maximize the "
        "weighted average CAPM return of the portfolio subject to the risk tolerance constraint.\n\n"
        f"Funds ranked by CAPM return (highest to lowest):\n{fund_lines}\n\n"
        f"HARD CONSTRAINT — your weighted average return MUST be strictly greater than "
        f"{equal_weight_return * 100:.2f}% (the equal-weight baseline). "
        f"It should also beat the S&P 500 at {MARKET_RETURN * 100:.1f}% if risk tolerance allows.\n\n"
        f"Risk tolerance: {risk}/10  |  Time horizon: {request.years} yr  |  "
        f"Initial investment: ${request.initialInvestment:,.0f}\n\n"
        f"Step-by-step allocation algorithm you MUST follow:\n"
        f"1. Sort funds by CAPM return descending (already done above).\n"
        f"2. Assign a raw score to each fund = CAPM_return ^ (1 + {risk}/10). "
        f"   Higher risk tolerance amplifies the score difference, concentrating weight in top performers.\n"
        f"3. Normalize raw scores so they sum to 100. These are your initial weights.\n"
        f"4. Cap any single fund at {min(70, 30 + risk * 4)}% (risk-adjusted cap: higher risk = higher cap).\n"
        f"5. Redistribute any excess weight proportionally to the remaining funds.\n"
        f"6. Funds ranked in the bottom half may receive 0% if their CAPM return is "
        f"   more than 1% below the top fund — do NOT include dead weight.\n"
        f"7. Verify: sum(weight_i * capm_return_i) > {equal_weight_return * 100:.2f}%. "
        f"   If not, shift more weight to the top-ranked fund.\n\n"
        f"The result should {concentration} concentrate weight in the top {top_n} fund(s).\n\n"
        'Respond ONLY with this exact JSON (no markdown, no extra text):\n'
        '{\n'
        '  "portfolio_personality": "short creative label",\n'
        '  "personality_icon": "one emoji",\n'
        '  "summary": "2-3 sentence explanation of why this allocation beats equal-weight",\n'
        '  "allocations": [\n'
        '    {\n'
        '      "ticker": "TICKER",\n'
        '      "weight_percent": 45,\n'
        f'      "dollar_amount": {request.initialInvestment * 0.45:.0f},\n'
        '      "rationale": "one sentence citing this fund\'s CAPM return and why it earns this weight",\n'
        '      "risk_level": "Low|Medium|High"\n'
        '    }\n'
        '  ],\n'
        '  "alternatives": [\n'
        '    { "ticker": "TICKER", "reason": "one sentence" }\n'
        '  ],\n'
        '  "risk_warning": "one sentence disclaimer"\n'
        '}'
    )

    # Call Gemini API
    gemini_url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent"
    )
    payload = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode()
    try:
        req = urllib.request.Request(
            gemini_url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            gemini_data = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {e.read().decode()}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Gemini API call failed: {str(e)}")

    # Parse Gemini's JSON response
    try:
        text: str = gemini_data["candidates"][0]["content"]["parts"][0]["text"].strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        result = json.loads(text.strip())
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to parse Gemini response: {str(e)}")

    # Override return numbers with deterministic math from actual allocation weights × CAPM
    allocations = result.get("allocations", [])
    total_weight = sum(a.get("weight_percent", 0) for a in allocations)
    if total_weight > 0 and allocations:
        ai_return = sum(
            (a.get("weight_percent", 0) / total_weight) * capm_map.get(a["ticker"], MARKET_RETURN)
            for a in allocations
        )
    else:
        ai_return = equal_weight_return

    # Spread based on risk tolerance (±1% conservative → ±3.5% aggressive)
    risk_spread = 0.01 + (request.riskTolerance - 1) / 9 * 0.025
    result["expected_return_low"] = round(max(0.0, ai_return - risk_spread) * 100, 2)
    result["expected_return_high"] = round((ai_return + risk_spread) * 100, 2)
    result["expected_final_value_low"] = round(principal * (1 + max(0.0, ai_return - risk_spread)) ** n_years, 0)
    result["expected_final_value_high"] = round(principal * (1 + ai_return + risk_spread) ** n_years, 0)

    # Add baselines
    result["equal_weight_return"] = round(equal_weight_return * 100, 2)
    result["equal_weight_value"] = round(principal * (1 + equal_weight_return) ** n_years, 0)
    result["market_baseline_return"] = round(MARKET_RETURN * 100, 2)
    result["market_baseline_value"] = round(principal * (1 + MARKET_RETURN) ** n_years, 0)

    return result


# -----------------------
# -----------------------
# Auth Endpoints
# -----------------------
@app.post("/auth/register", response_model=TokenResponse, status_code=201)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    user = User(email=body.email, hashed_password=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=create_token(user.id, user.email), email=user.email)


@app.post("/auth/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email).first()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return TokenResponse(access_token=create_token(user.id, user.email), email=user.email)


@app.get("/auth/me")
def me(current_user: User = Depends(get_current_user)):
    return {"id": current_user.id, "email": current_user.email}


# Investment History (DB)
# -----------------------
@app.post("/api/investments", response_model=InvestmentResponse, status_code=201)
def save_investment(body: SaveInvestmentRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    record = InvestmentRecord(
        user_id=current_user.id,
        fund_ticker=body.fund_ticker,
        fund_name=body.fund_name,
        principal=body.principal,
        annual_contribution=body.annual_contribution,
        duration_years=body.duration_years,
        expected_return_rate=body.expected_return_rate,
        projected_value=body.projected_value,
        notes=body.notes,
    )
    db.add(record)
    db.flush()
    for s in body.snapshots:
        db.add(FundSnapshot(investment_id=record.id, year=s.year, value=s.value))
    db.commit()
    db.refresh(record)
    return _to_response(record)


@app.get("/api/investments", response_model=List[InvestmentResponse])
def list_investments(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    records = db.query(InvestmentRecord).filter(
        InvestmentRecord.user_id == current_user.id
    ).order_by(desc(InvestmentRecord.created_at)).all()
    return [_to_response(r) for r in records]


@app.get("/api/investments/{investment_id}/snapshots", response_model=List[SnapshotOut])
def get_snapshots(investment_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    snaps = db.query(FundSnapshot).filter(
        FundSnapshot.investment_id == investment_id,
        InvestmentRecord.user_id == current_user.id,
    ).order_by(FundSnapshot.year).all()
    return [SnapshotOut(year=s.year, value=s.value) for s in snaps]


@app.delete("/api/investments/{investment_id}", status_code=204)
def delete_investment(investment_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    record = db.query(InvestmentRecord).filter(
        InvestmentRecord.id == investment_id,
        InvestmentRecord.user_id == current_user.id,
    ).first()
    if not record:
        raise HTTPException(status_code=404, detail="Investment not found")
    db.delete(record)
    db.commit()


def _to_response(r: InvestmentRecord) -> InvestmentResponse:
    return InvestmentResponse(
        id=r.id,
        fund_ticker=r.fund_ticker,
        fund_name=r.fund_name,
        principal=r.principal,
        annual_contribution=r.annual_contribution,
        duration_years=r.duration_years,
        expected_return_rate=r.expected_return_rate,
        projected_value=r.projected_value,
        notes=r.notes,
        created_at=r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
        snapshots=[SnapshotOut(year=s.year, value=s.value) for s in sorted(r.snapshots, key=lambda x: x.year)],
    )
