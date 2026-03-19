# GS ELS Challenge

[Challenge Documentation](https://docs.google.com/document/d/1m3kNhTTx0d1qD3q85l3wXQLhopnLVUlof7TsM5WmkC4/edit?tab=t.0)

## How to Run

You will need two separate terminal windows.

### 1. Backend (FastAPI)
Create the virtual environment, install the required Python packages, and start the server:
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install fastapi uvicorn pydantic numpy
uvicorn main:app --reload
```

### 2. Frontend (Angular)
Install all the required Node modules and start the development server:
```bash
cd frontend
npm install
npm start
```