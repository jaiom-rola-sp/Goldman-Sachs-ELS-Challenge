# 🚀 Quick Start Guide

## Get Up and Running in 3 Steps

### Step 1: Start the Backend (Terminal 1)

```bash
cd backend
python3 -m venv venv && source venv/bin/activate 
python -m uvicorn main:app --reload
```

You should see:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
```

### Step 2: Start the Frontend (Terminal 2)

```bash
cd frontend
ng serve
```

You should see:
```
** Angular Live Development Server is listening on localhost:4200 **
```

### Step 3: Open Your Browser

Navigate to: **http://localhost:4200**

---

## 🎯 Using the Application

1. **Select a Mutual Fund** from the dropdown
2. **Enter Investment Amount** (e.g., $10,000)
3. **Choose Time Horizon** (1-50 years)
4. **Click "Calculate Future Value"**
5. **View Results** on the right panel

---

## ⚠️ Troubleshooting

### Backend won't start?
```bash
# Install dependencies
pip install fastapi uvicorn

# Make sure you have the funds data
cd backend
python fetch_funds.py
```

### Frontend won't start?
```bash
# Install dependencies
cd frontend
npm install

# Make sure Angular CLI is installed globally
npm install -g @angular/cli
```

### "Failed to load mutual funds" error?
- Make sure the backend is running on port 8000
- Check that `data/funds.csv` exists
- Run `python backend/fetch_funds.py` if needed

---

## 📊 What You Should See

### Backend Running:
- API docs available at: http://localhost:8000/docs
- Endpoints: `/funds`, `/calculate`, `/funds/{fund_id}`

### Frontend Running:
- Professional Goldman Sachs-style interface
- Clean blue and white color scheme
- Responsive two-panel layout
- Real-time calculation results

---

## 🎨 Key Features

✅ Professional Goldman Sachs-inspired design  
✅ Real-time CAPM calculations  
✅ Continuous compounding formula  
✅ Interactive sliders and inputs  
✅ Detailed results breakdown  
✅ Error handling and validation  
✅ Responsive design  
✅ Loading states  

---

## 📁 Project Structure

```
GS-ELS-Challenge/
├── backend/
│   ├── main.py              # FastAPI server
│   ├── fetch_funds.py       # Data fetcher
│   └── README.md
├── frontend/
│   ├── src/app/
│   │   ├── services/        # API service
│   │   ├── app.ts          # Main component
│   │   └── app.html        # Template
│   └── package.json
├── data/
│   └── funds.csv           # Mutual fund data
└── QUICKSTART.md           # This file
```

---

## 💡 Tips

- Use the slider for quick time horizon adjustments
- Watch the results update in real-time
- Check the "Fund Details" section for CAPM calculations
- View the "Investment Summary" for ROI breakdown

---

## 🎓 For Your Presentation

Key talking points:
1. **Professional Design**: Goldman Sachs corporate standards
2. **Angular + FastAPI**: Modern full-stack architecture
3. **CAPM Model**: Capital Asset Pricing Model implementation
4. **Continuous Compounding**: Accurate long-term projections
5. **Type Safety**: TypeScript throughout
6. **Responsive**: Works on all devices
7. **Error Handling**: Robust validation and user feedback

---

## 📞 Need Help?

1. Check browser console for errors (F12)
2. Verify both servers are running
3. Check network tab for API calls
4. Ensure ports 4200 and 8000 are available

---

**Ready to impress! 🌟**
