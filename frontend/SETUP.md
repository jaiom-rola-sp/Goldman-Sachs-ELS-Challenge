# Goldman Sachs Investment Calculator - Frontend Setup

## Overview
Professional Angular frontend for the Goldman Sachs Emerging Leaders Technical Challenge. Features a clean, corporate design inspired by Goldman Sachs standards.

## Prerequisites
- Node.js (v18 or higher)
- Angular CLI (`npm install -g @angular/cli`)
- Backend API running on `http://localhost:8000`

## Installation

1. Navigate to the frontend directory:
```bash
cd frontend
```

2. Install dependencies:
```bash
npm install
```

## Running the Application

1. **Start the Backend First** (in a separate terminal):
```bash
cd backend
python -m uvicorn main:app --reload
```

2. **Start the Angular Frontend**:
```bash
cd frontend
ng serve
```

3. Open your browser and navigate to:
```
http://localhost:4200
```

## Features

### Professional UI Components
- **Goldman Sachs Branding**: Clean, corporate design with GS color scheme
- **Responsive Layout**: Works on desktop, tablet, and mobile devices
- **Real-time Validation**: Instant feedback on user inputs
- **Loading States**: Visual feedback during API calls
- **Error Handling**: User-friendly error messages

### Investment Calculator
- **Mutual Fund Selection**: Dropdown with all available funds
- **Investment Amount**: Dollar input with currency formatting
- **Time Horizon**: Slider and input (1-50 years)
- **Future Value Calculation**: Real-time CAPM-based projections

### Results Display
- **Future Value**: Large, prominent display of projected value
- **Investment Summary**: Initial investment, total gain, ROI percentage
- **Fund Details**: Complete breakdown of calculation parameters
- **Formula Information**: Educational content about CAPM and continuous compounding

## Technology Stack

- **Angular 21**: Latest version with standalone components
- **TypeScript**: Type-safe development
- **Tailwind CSS**: Utility-first styling
- **RxJS**: Reactive programming for API calls
- **FormsModule**: Two-way data binding

## Project Structure

```
frontend/
├── src/
│   ├── app/
│   │   ├── services/
│   │   │   └── investment.service.ts    # API communication
│   │   ├── app.ts                       # Main component logic
│   │   ├── app.html                     # Template
│   │   ├── app.css                      # Custom styles
│   │   └── app.config.ts                # App configuration
│   ├── styles.css                       # Global styles (Tailwind)
│   └── index.html                       # Entry point
├── angular.json                         # Angular configuration
├── package.json                         # Dependencies
└── tsconfig.json                        # TypeScript config
```

## API Integration

The frontend connects to the FastAPI backend at `http://localhost:8000` with the following endpoints:

- `GET /funds` - Retrieve all mutual funds
- `GET /funds/{fund_id}` - Get specific fund details
- `GET /calculate` - Calculate future investment value

## Customization

### Changing API URL
Edit `src/app/services/investment.service.ts`:
```typescript
private apiUrl = 'http://localhost:8000'; // Change this
```

### Styling
The application uses Tailwind CSS. Modify colors and styles in:
- `src/app/app.html` - Component template
- `src/app/app.css` - Custom styles
- `src/styles.css` - Global styles

## Building for Production

```bash
ng build --configuration production
```

Output will be in `dist/frontend/browser/`

## Troubleshooting

### Backend Connection Issues
- Ensure backend is running on `http://localhost:8000`
- Check CORS is enabled in backend
- Verify network requests in browser DevTools

### Port Already in Use
```bash
ng serve --port 4201  # Use different port
```

### Module Not Found
```bash
npm install  # Reinstall dependencies
```

## Development Tips

1. **Hot Reload**: Changes auto-reload in development mode
2. **DevTools**: Use Angular DevTools browser extension
3. **Console**: Check browser console for errors
4. **Network Tab**: Monitor API calls in browser DevTools

## Next Steps

Consider adding these bonus features:
- Multiple fund comparison
- Historical performance charts
- Portfolio optimization
- Export results to PDF
- Save calculations to database
- Unit tests with Jasmine
- E2E tests with Cypress
