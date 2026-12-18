# SpareBridge MIDC — Emergency Spare-Part Finder & SOS Dispatch

Built for **Junction 2027 Hackathon (Problem 2: The Missing Spare Part)** targeting Nagpur's **Hingna MIDC, MIHAN, Wadi, and Butibori** industrial ecosystem.

## What It Solves
1. **Messy / Imperfect Stock Onboarding (`NestJS IngestionModule`)**:
   - Small factories & dealers upload sloppy Excel/CSV sheets (even with Hinglish headers like `Saman ka naam`, `Stock`, `Rate`), photos of paper stock registers (via **Tesseract.js OCR** or optional **Gemini Vision**), or paste WhatsApp stock messages.
   - Automatically normalizes part codes, detects category/brand, suggests compatible equivalents, and keeps full store lists private (`match_only`).
2. **Smart & Compatible Part Matching (`NestJS PartsModule`)**:
   - Matches exact normalized codes (`6205 2rs` → `SKF 6205-2RS`), cross-brand compatible equivalents (`FAG 6205-2RSR`, `NBC 6205-2RS`), and spec keywords sorted by distance (km) and pickup ETA.
3. **Real-Time "Line-Down SOS" Dispatch (`NestJS SosModule` + `Socket.IO`)**:
   - Full live 4-step workflow synced in real time across factory and supplier screens:
     `SOS Sent` → `Part Confirmed & Held (2-Hr Hold + Gate-Pass OTP)` → `Out for Pickup` → `Delivered & Line Restarted`.
4. **Nagpur MIDC/MIHAN Cluster Map & Pilot Rollout (`Leaflet` + `AnalyticsModule`)**:
   - Interactive map of Nagpur industrial hubs showing live SOS pickup links, downtime hours saved, ₹ loss prevented, and a phased rollout from 10 Hingna MIDC nodes outward.

## Running Locally

### Production / Single-Server Mode (NestJS serves API + WebSockets + built React UI)
```powershell
cd backend
npm run build
cd ..\frontend
npm run build
cd ..\backend
npm start
```
Then open **http://localhost:3001**.

### Development Mode (Two Terminals)
Terminal 1 (NestJS API + Socket.IO on `:3001`):
```powershell
cd backend
npm run start:dev
```
Terminal 2 (React + Vite on `:5173`):
```powershell
cd frontend
npm run dev
```

*(Optional)* Set `GEMINI_API_KEY` in `backend` environment if you want paper register photos parsed via Gemini Vision instead of the built-in offline Tesseract.js OCR.

## 2-Minute Judge Demo Flow
1. **Messy Data Onboarding (`Messy Excel / Photo OCR` tab):** Click **Test Paper Register Photo (OCR)** or **Test Messy Hinglish CSV** → show how paper registers & sloppy spreadsheets normalize automatically → click **Confirm & Publish to Search**.
2. **Live 2-Sided SOS (`Live 2-Sided Demo` tab):** Search `6205-2RS` (or `6208-2RS` just imported!) → click **Request & Hold Now** → watch the right-hand **Dealer Desk** chime & light up instantly via Socket.IO → click **Confirm & Hold 2 Hrs** → click **Dispatch Pickup** (with Google Maps **Pickup Route** & **WhatsApp Pass**) → enter the **Gate-Pass OTP** → **Verify OTP & Restart Line** to see downtime & ₹ saved.
3. **Nagpur Cluster Map (`Nagpur Cluster Map & Impact` tab):** Show live Hingna MIDC / MIHAN / Butibori nodes, pickup routes, and the 3-phase rollout roadmap.
4. Use **Reset Demo** in the top bar before each presentation to restore the clean seeded state.

