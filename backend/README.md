# Backend — Mutual Fund Calculator API

Built with **FastAPI**. Entry point: `main.py`

---

## Imports

| Import | Purpose |
|---|---|
| `math` | Provides `math.exp()` for continuous compounding formula |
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

## Mock Data (lines 51–96)

`RISK_FREE_RATE = 0.0425` — current 10-year US Treasury yield (4.25%)

`FUNDS` — hardcoded list of 5 real mutual funds:

| Ticker | Fund | β |
|---|---|---|
| VFIAX | Vanguard 500 Index (S&P 500) | 1.00 |
| FCNTX | Fidelity Contrafund | 1.08 |
| ABNDX | American Funds Bond (low risk) | 0.25 |
| OTCFX | T. Rowe Price Small Cap (higher risk) | 1.35 |
| DODFX | Dodge & Cox International | 0.90 |

> **Bug (line 96):** `FUNDS_BY_ID` is a **set** `{f.id for f in FUNDS}`, not a dict. Should be `{f.id: f for f in FUNDS}` to support `.get(fund_id)` lookups.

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

> **Bug (line 133):** `repsponse_model` is misspelled — should be `response_model`
