# Sushant Ghadge — Course Platform

Next.js (App Router) course platform with PostgreSQL (Drizzle ORM), Cloudflare R2 video/asset storage, Razorpay checkout, and Resend email notifications.

## Prerequisites

- **Node.js** 20+ (tested on Node v24.7.0 / npm 11.5.2)
- **PostgreSQL** (`DATABASE_URL` in `.env.local`)
- **Cloudflare R2** bucket + S3 credentials
- **Razorpay** API & webhook keys

> **Windows Tip:** Avoid running `npm install` or `next dev` inside a OneDrive-synced folder (OneDrive file locks can stall `node_modules`). Keep your local runnable copy in a non-OneDrive path such as `C:\dev\sushant_website`.

## 1. Environment Variables

Ensure `.env.local` exists in the project root with your credentials:

- **Database & Auth:** `DATABASE_URL`, `JWT_SECRET`, `NEXT_PUBLIC_APP_URL`
- **Razorpay:** `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Cloudflare R2:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`
- **Optional (Email / Google OAuth / Redis):** `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REDIS_URL`

## 2. Install Dependencies

```powershell
npm install --prefer-offline --no-audit --no-fund
```

## 3. Run in Development

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Key Routes
- `/` — Public landing page & courses
- `/dashboard` — Purchased courses, video downloads & order history
- `/admin/courses` — Course creation, lesson management & Cloudflare R2 uploads
- `/login` & `/register` — Account sign-in / registration (quick guest checkout is also built into `Buy Now` / `Enroll Now`)

## 4. Type-Check, Build & Production Start

```powershell
# TypeScript check
npx tsc --noEmit

# Production build & start
npm run build
npm run start
```
