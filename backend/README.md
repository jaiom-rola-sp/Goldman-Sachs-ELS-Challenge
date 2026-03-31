# Backend — Mutual Fund Calculator API

Built with **FastAPI**. Entry point: `main.py`

---

## Imports

| Import | Purpose |
|---|---|
| `math` | Provides `math.exp()` for continuous compounding formula |
| `csv` | Reads fund data from `funds.csv` at startup |
| `os` | Builds the file path to `funds.csv` in a platform-safe way |
| `FastAPI` | Core web framework — creates the app instance |
| `Query` | Defines and validates URL query parameters |
| `HTTPException` | Returns HTTP error responses (e.g. 404) — similar to `throws` in Java |
| `BaseModel` | Pydantic base class for typed data schemas |
| `List`, `Optional` | Type hints for response models and optional parameters |

### Query
Manages inputs into route functions. Comes in two forms:

- `Query(None)` — parameter is **optional**, defaults to `None`
- `Query(...)` — parameter is **required**, returns 422 error if missing

```python
@app.get("/calculate")
def get_future_value(
    fund_id: str = Query(...),              # required
    principal: float = Query(..., gt=0),    # required, must be > 0
    years: int = Query(..., gt=0, le=50),   # required, must be 1–50
):
# URL: /calculate?fund_id=fund_2&principal=1000&years=10
```

Validation constraints: `gt` (greater than), `ge` (≥), `lt` (less than), `le` (≤)

`description=` feeds into **Swagger docs** — auto-generated interactive API docs available at `/docs` when the server is running.

### Pydantic & BaseModel
Pydantic validates that incoming data matches your defined types. `BaseModel` gives your class:

1. **Automatic type coercion/validation** — passing `"0.105"` for a `float` field auto-converts it; passing `"abc"` raises an error
2. **Easy construction from dicts** — `MutualFund(**data)`
3. **Serialization** — `fund.model_dump()` → dict, `fund.model_dump_json()` → JSON string

### Optional
`Optional[str]` means a value can be `str` **or** `None`. Required when using `= None` as a default to avoid a type contradiction:

```python
# Wrong — says must be str, but allows None
category: str = Query(None)

# Correct — explicitly allows None
category: Optional[str] = Query(None)
```

---

## Data Models

### `MutualFund` (line 26)

| Field | Type | Description |
|---|---|---|
| `id` | `str` | Unique fund identifier |
| `name` | `str` | Full fund name |
| `ticker` | `str` | Stock ticker symbol |
| `category` | `str` | Fund category (e.g. `"Large Blend"`) |
| `expected_return_rate` | `float` | Annualized expected return as a decimal |
| `beta` | `float` | Sensitivity to market movements |

### `FutureValueResponse` (line 34)
Response schema returned by `/calculate`. Echoes inputs alongside computed values.

| Field | Description |
|---|---|
| `adjusted_rate` | CAPM-adjusted rate |
| `future_value` | Final computed investment value |

---

## Data Layer

### Where data comes from

Fund data is sourced from **Yahoo Finance** via the `yfinance` library and stored locally in `data/funds.csv`. This replaces the old hardcoded list.

**Data flow:**
```
fetch_funds.py  →  Yahoo Finance (yfinance)  →  data/funds.csv  →  main.py (on startup)
```

### `fetch_funds.py` — Data Fetcher

A one-time setup script. Run it before starting the API to populate `funds.csv`.

```bash
pip install yfinance
python fetch_funds.py
```

**How it works:**

1. Loops through the `TICKERS` list (`VFIAX`, `FCNTX`, `ABNDX`, `OTCFX`, `DODFX`)
2. For each ticker, calls `yf.Ticker(ticker).info` to get a dict of fund metadata from Yahoo Finance
3. Extracts the fields the API needs:

| yfinance field | Maps to |
|---|---|
| `longName` | `name` |
| `category` | `category` |
| `threeYearAverageReturn` | `expected_return_rate` |
| `beta3Year` or `beta` | `beta` |

4. Writes all funds as rows to `../data/funds.csv`

> If a field isn't available for a ticker, it falls back to a safe default (`0.0` for return, `1.0` for beta, `"Unknown"` for category).

### `load_funds()` in `main.py`

Called once at startup. Reads `data/funds.csv` and constructs the `FUNDS` list of `MutualFund` objects. If the CSV doesn't exist, the server raises an error immediately rather than failing silently later.

```
startup → load_funds() → reads funds.csv → builds FUNDS list → FUNDS_BY_ID dict
```

`FUNDS_BY_ID` is a dict keyed by `fund_id` (e.g. `"fund_1"`) for O(1) lookups in the `/calculate` and `/funds/{fund_id}` routes.

### Funds

| Ticker | Fund | Category |
|---|---|---|
| VFIAX | Vanguard 500 Index | Large Blend |
| FCNTX | Fidelity Contrafund | Large Cap Growth |
| ABNDX | American Funds Bond | Intermediate Core Bond |
| OTCFX | T. Rowe Price Small Cap | Small Cap Blend |
| DODFX | Dodge & Cox International | Foreign Large Blend |

`RISK_FREE_RATE = 0.0425` — current 10-year US Treasury yield (4.25%). Update manually when it changes.

---

## Helper Methods

### `calculate_future_value(principal, rate, years)` (line 102)
Implements **continuous compounding**:

```
FV = P × e^(r × t)

P = principal (initial investment)
r = CAPM-adjusted rate
t = time in years
```

### `capm_rate(beta, expected_return, risk_free)` (line 109)
Implements the **Capital Asset Pricing Model (CAPM)**:

```
r = risk_free_rate + β × (expected_return - risk_free_rate)
```

Adjusts the expected return based on the fund's market sensitivity (beta).

---

## Routes & Endpoints

| Method | Route | Description |
|---|---|---|
| `GET` | `/funds` | Returns all funds. Optional `?category=` filter. |
| `GET` | `/funds/{fund_id}` | Returns a single fund by ID. |
| `GET` | `/calculate` | Calculates future investment value. |
| `POST` | `/api/ai/portfolio` | Generates an AI portfolio recommendation from selected fund tickers and user preferences. |
| `GET` | `/currencies` | Returns supported currency codes for the converter. |
| `POST` | `/convert` | Converts an amount between two supported currencies. |

### `GET /funds`
- Returns full `FUNDS` list by default
- Accepts optional `?category=Large Blend` query param (case-insensitive)
- Returns `404` if category has no matching funds

### `GET /funds/{fund_id}`
- Returns a single `MutualFund` by path param
- Returns `404` if ID not found

### `GET /calculate`
Required query params: `fund_id`, `principal` (> 0), `years` (1–50)

Computes and returns a `FutureValueResponse` using CAPM + continuous compounding.

### `POST /api/ai/portfolio`

The AI optimizer combines deterministic finance data with an LLM-generated recommendation.

**Request body**

```json
{
  "tickers": ["VFIAX", "FCNTX", "VWAHX"],
  "riskTolerance": 6,
  "years": 5,
  "initialInvestment": 10000
}
```

**Required backend config**

- `GEMINI_API_KEY` or `GOOGLE_API_KEY` in `backend/.env`
- Optional: `GEMINI_MODEL` in `backend/.env`
- Current default model in code: `gemini-2.5-flash-lite`

**Execution flow**

1. Validate the request.
2. Resolve a Gemini API key from the request override or the backend environment.
3. For each ticker, attempt to fetch a fresh beta from Newton Analytics:
   `https://api.newtonanalytics.com/stock-beta/?ticker=...&index=%5EGSPC&interval=1mo&observations=12`
4. If the beta lookup fails, fall back to the corresponding `beta` already stored in `FUNDS`.
5. If no beta can be found at all, fall back to `1.0`.
6. Clamp beta into the backend safety range (`MIN_BETA` to `MAX_BETA`).
7. Compute a CAPM-style expected return for each fund:

```text
capm_return = RISK_FREE_RATE + beta × (MARKET_RETURN - RISK_FREE_RATE)
```

8. Build a structured prompt containing:
   - Each ticker
   - The resolved beta
   - The CAPM expected annual return
   - User risk tolerance
   - Time horizon
   - Initial investment
   - Current backend risk-free rate
9. Send that prompt to Gemini with `POST /v1beta/models/{GEMINI_MODEL}:generateContent`.
10. Require Gemini to answer in a strict JSON shape.
11. Strip surrounding markdown code fences if Gemini adds them anyway.
12. Parse the returned JSON and forward it to the frontend.

**Why the route does both finance logic and AI**

- The finance portion is deterministic and grounded in backend data and external beta lookups.
- The AI portion turns that data into a portfolio narrative and allocation suggestion.
- This split keeps the frontend thin: the browser only sends user selections, while the server owns the prompt construction and API key.

**Response shape**

```json
{
  "portfolio_personality": "The Steady Grower",
  "personality_icon": "📈",
  "summary": "Balanced allocation with moderate growth exposure.",
  "allocations": [
    {
      "ticker": "VFIAX",
      "weight_percent": 40,
      "dollar_amount": 4000,
      "rationale": "Core large-cap exposure.",
      "risk_level": "Medium"
    }
  ],
  "expected_return_low": 6.5,
  "expected_return_high": 10.2,
  "expected_final_value_low": 13400,
  "expected_final_value_high": 18000,
  "alternatives": [
    {
      "ticker": "FCNTX",
      "reason": "Higher active-growth tilt."
    }
  ],
  "risk_warning": "Projected returns are estimates, not guarantees."
}
```

**Failure modes**

- `400` if `tickers` is empty
- `500` if no Gemini API key is available on the backend
- `502` if the Gemini API rejects the request or the response cannot be parsed as JSON

### `GET /currencies`

Returns the hardcoded list of supported currency codes.

### `POST /convert`

Converts between supported currencies using the backend's in-memory exchange-rate table.
