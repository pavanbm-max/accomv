# Ignitron QR, Print Pass, Email Template & SMTP Extraction Kit

## Included Features & Files
1. **SMTP Mailer (Native Deno TLS / STARTTLS)**
   - `supabase/functions/_shared/smtp.ts`
   - `supabase/functions/_shared/cors.ts`
   - `supabase/functions/_shared/supabaseClient.ts`
2. **Email Template & Confirmation Dispatch**
   - `supabase/functions/_shared/emailTemplate.ts`
   - `supabase/functions/send-confirmation/index.ts`
3. **QR Generation & A4 Printable Pass**
   - `src/pages/ConfirmationPage.tsx`
   - `src/components/PrintablePass.tsx`
   - `src/index.css` (`@page` and `@media print` rules)
4. **Live QR Scanner & Check-In Verification**
   - `src/pages/QrScanPage.tsx`
   - `supabase/functions/check-in/index.ts`

## Setup in Your New Project

### 1. Install Frontend Packages
```bash
npm install qrcode.react jsqr
```

### 2. Configure Supabase Edge Function Secrets
```bash
npx supabase secrets set \
  SMTP_HOST=smtp.gmail.com \
  SMTP_PORT=465 \
  SMTP_USER=your-email@gmail.com \
  SMTP_FROM=your-email@gmail.com \
  SMTP_PASS=your-16-char-app-password \
  PUBLIC_APP_URL=https://your-production-domain.com \
  --project-ref <YOUR_PROJECT_REF>
```

### 3. Deploy Edge Functions
```bash
npx supabase functions deploy send-confirmation --project-ref <YOUR_PROJECT_REF>
npx supabase functions deploy check-in --project-ref <YOUR_PROJECT_REF>
```
