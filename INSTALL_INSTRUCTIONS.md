# 🔧 Installation Instructions

## Fix Applied: Added Zone.js

Zone.js is now added to your project. Follow these steps:

### Step 1: Stop the Current Server

In your terminal where `ng serve` is running:
- Press `Ctrl + C` to stop the server

### Step 2: Install Zone.js

```bash
cd c:\Users\Sophi\cs201\GS-ELS-Challenge\frontend
npm install
```

### Step 3: Restart the Server

```bash
ng serve
```

### Step 4: Open Your Browser

Navigate to: **http://localhost:4200**

---

## What Was Fixed

1. ✅ Added `zone.js` to `package.json` dependencies
2. ✅ Imported `zone.js` in `main.ts`

Zone.js is required by Angular for change detection and async operations.

---

## Full Startup Sequence

### Terminal 1 - Backend:
```bash
cd c:\Users\Sophi\cs201\GS-ELS-Challenge\backend
python -m uvicorn main:app --reload
```

### Terminal 2 - Frontend:
```bash
cd c:\Users\Sophi\cs201\GS-ELS-Challenge\frontend
npm install
ng serve
```

### Browser:
Open: **http://localhost:4200**

---

You should now see the Goldman Sachs Investment Calculator! 🎉
