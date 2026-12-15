# Bongo IQ — Radiology & Neuroimaging Platform

- **Owner:** Srikrishna bar
- **Contact / Support Phone:** +91 9002413094
- **Development Version:** 1.0.0
- **Regulatory Notice:** Clinical use is prohibited until the required technical, security, clinical and regulatory validation has been completed.

## Architecture (Approved C + D + E Combination)

1. **Panel C — Main Server & Super Admin Dashboard (`/admin/*`)**
   - Dark technical dashboard (`#031522` / `#061E30` / `#0B344D` / `#00D9F5` / `#FFAA00`)
   - Network-wide KPIs, organization & branch onboarding, radiologist assignment, RBAC user management, desktop connector monitor, billing & GST invoices, real Node.js & PostgreSQL Server Monitor, and immutable Audit Logs.
2. **Panel D — Company & Diagnostic Center Client Portal (`/client/*`)**
   - Navy sidebar (`#061E30`) + crisp medical operational workspace (`#F2F6FA` / `#FFFFFF`) with Royal Blue (`#087CF0`) highlights.
   - Live study trend & modality-wise charts, high-density Orders & Worklist table, 5-step New Order & real DICOM Part 10 (`.dcm` / `.zip`) upload wizard, Patient Directory, Report Delivery with QR-verified PDF generation, and Billing.
3. **Dedicated Full-Screen DICOM Image Viewer (`/viewer/:studyId`)**
   - Launched directly from the **Eye** icon on any order (pure black diagnostic viewport, zero dashboard/editor clutter).
   - True 3D volumetric MPR (`Axial`, `Sagittal`, `Coronal`, `3-Plane MPR`, `1×1`, `1×2`, `2×1`, `2×2`), `MIP`/`MinIP`/`AvgIP` slab projections, interactive Window/Level + modality presets, calibrated mm measurements (Length, Angle, Bidirectional, Rect/Ellipse/Freehand ROI, Probe distinguishing CT HU vs MRI SI), cine playback, derived orientation markers, DICOM Metadata Inspector, and local `.dcm` drag-and-drop.
4. **Panel E — Radiologist Reporting Workstation (`/radiologist/*`)**
   - Bongo Smart Worklist (STAT-first priority queue), Case Claiming, combined embedded DICOM Viewer + Complete Clinical Report Editor, structured MRI/CT/X-Ray Template Library (zero auto-inserted unverified normal findings), Web Speech API Voice Dictation (English + Bengali `bn-IN`) with live audio waveform, explicit Clinical Sign-Off, immutable Version History + Addenda/Amendments, and disabled-by-default Workflow Formatting Helper.
5. **Windows Desktop DICOM Connector (`/desktop-connector/bongo_iq_connector.py`)**
   - Python (`pynetdicom`, `pydicom`, SQLite local retry queue) C-ECHO/C-STORE SCP bridge.

## Stack & Persistence

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons, `dicom-parser`, `jszip`, `jspdf`, `qrcode`.
- **Backend & Database:** Express + TypeScript (`server.ts`), Cloud SQL PostgreSQL with Drizzle ORM (`src/db/schema.ts`), Firebase Authentication with server-side `firebase-admin` ID token verification.
