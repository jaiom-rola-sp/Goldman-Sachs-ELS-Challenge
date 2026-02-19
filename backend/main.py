""" 
Backend REST API built with FastAPI 

Endpoints:
- GET /funds
- GET /calculate
"""


import math
from fastapi import FASTAPI
import fastapi
import pydantic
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
    


