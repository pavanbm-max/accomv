import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BedDouble, Calendar, Clock, Mail, MapPin, Phone, ShieldCheck, Utensils, Users } from 'lucide-react';
import { formatDate, formatINR } from '../lib/formatters';
import type { PreRegistration } from '../types';

interface PrintablePassProps {
  registration: PreRegistration;
  memberIndex?: number; // 0 = lead/solo, 1+ = teammate
  scanUrl?: string;
}

export const PrintablePass: React.FC<PrintablePassProps> = ({
  registration,
  memberIndex = 0,
  scanUrl,
}) => {
  const isTeam = Boolean(registration.is_team && registration.team_members && registration.team_members.length > 0);
  const teammate = memberIndex > 0 && registration.team_members ? registration.team_members[memberIndex - 1] : null;

  const participantName = teammate ? teammate.fullName : registration.full_name;
  const participantMobile = teammate ? teammate.mobile : registration.mobile;
  const participantEmail = teammate?.email && teammate.email.includes('@') ? teammate.email : registration.email;
  const participantGender = teammate?.gender || registration.gender || 'Male';
  const passReferenceId = memberIndex > 0 ? `${registration.reference_id}-M${memberIndex + 1}` : registration.reference_id;
  const roleLabel = isTeam ? (memberIndex === 0 ? 'Team Lead' : `Team Member #${memberIndex + 1}`) : 'Individual Participant';

  const blockLabel = participantGender === 'Female' ? 'Girls Hostel Block' : 'Boys Hostel Block';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://accomv.vercel.app';
  const finalScanUrl = scanUrl || `${origin}/scan/${registration.reference_id}?member=${memberIndex}`;

  const meals = registration.meal_requirements;
  const hasMeals = Boolean(
    meals && ((meals.breakfast_quantity || 0) > 0 || (meals.lunch_quantity || 0) > 0 || (meals.dinner_quantity || 0) > 0)
  );

  return (
    <div className="w-full max-w-[680px] mx-auto bg-white text-[#0F172A] font-sans border border-[#CBD5E1] rounded-2xl overflow-hidden shadow-2xl print:shadow-none print:break-inside-avoid">
      {/* A. Official Credential Header (Deep Navy with Gold & Emerald Accents) */}
      <div className="bg-[#0B1F2A] text-white px-6 sm:px-7 py-5 border-b-[3px] border-[#059669]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/gmu-logo.png"
              alt="GM University"
              className="h-10 sm:h-11 w-auto object-contain flex-shrink-0"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
            <div className="h-8 w-px bg-white/20 flex-shrink-0 hidden sm:block" />
            <div className="min-w-0">
              <div className="font-heading font-extrabold tracking-tight text-lg text-[#00F5B8]">
                IGNITRON 2K26
              </div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#D4AF37] font-semibold mt-0.5">
                GM University · Davangere
              </div>
            </div>
          </div>

          <div className="sm:text-right flex-shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#059669]/25 border border-[#34D399]/50 text-[#A7F3D0] text-[10px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3 h-3" />
              Paid · Confirmed Pass
            </span>
            <div className="text-[11px] uppercase tracking-[0.14em] text-slate-300 font-semibold mt-1.5">
              Official Accommodation QR Pass
            </div>
          </div>
        </div>

        {/* Reference & Settlement Strip */}
        <div className="mt-4 pt-3.5 border-t border-white/15 flex items-end justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-300 font-medium">
              Pass Reference ID
            </div>
            <div className="font-mono text-xl sm:text-2xl font-bold tracking-wider text-white mt-0.5">
              {passReferenceId}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-300 font-medium">
              Total Tariff Settled
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#34D399] font-mono mt-0.5">
              {formatINR(registration.total_estimated_amount)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Credential Body */}
      <div className="relative overflow-hidden p-6 sm:p-7 space-y-6 bg-white">
        {/* B. QR Code & C. Participant Information */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
          {/* QR Container */}
          <div className="sm:col-span-5 flex flex-col items-center">
            <div className="p-3.5 bg-white border-2 border-[#0F172A]/15 rounded-xl flex flex-col items-center shadow-sm">
              <QRCodeSVG
                value={finalScanUrl}
                size={168}
                level="H"
                includeMargin={true}
              />
            </div>
            <div className="mt-2.5 text-center">
              <div className="font-mono text-xs font-bold tracking-wider text-[#0F172A]">
                {passReferenceId}
              </div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#059669] font-bold mt-0.5">
                Scan at Reception Desk
              </div>
            </div>
          </div>

          {/* Participant Details Grid */}
          <div className="sm:col-span-7 space-y-4">
            <div className="pb-3 border-b border-[#E2E8F0]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[#64748B] font-semibold">
                  {roleLabel}
                </span>
                {isTeam && registration.team_name && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-[#0F172A] text-[10px] font-bold">
                    <Users className="w-3 h-3 text-[#059669]" />
                    Team: {registration.team_name}
                  </span>
                )}
              </div>
              <div className="text-lg font-bold text-[#0F172A] leading-snug mt-0.5 break-words">
                {participantName}
              </div>
              <div className="text-xs text-[#475569] mt-1 break-words">
                {registration.college || 'Guest Participant'} • {registration.event_category || 'Ignitron 2K26'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Mobile
                </div>
                <div className="font-mono font-semibold text-[#0F172A]">+91 {participantMobile}</div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Hostel Block
                </div>
                <div className="font-semibold text-[#059669]">{blockLabel}</div>
              </div>

              <div className="col-span-2 space-y-0.5">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Pass Email
                </div>
                <div className="font-medium text-[#0F172A] break-all">{participantEmail}</div>
              </div>
            </div>
          </div>
        </div>

        {/* D. Stay Schedule & Meal Plan */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2E8F0]">
          {/* Check-in / Check-out Timings */}
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
            <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-bold flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#059669]" />
              <span>Stay Dates &amp; Check-In Timings</span>
            </div>
            {registration.accommodation_required ? (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <div className="text-[10px] text-[#64748B]">Check-In</div>
                  <div className="font-bold text-[#0F172A]">
                    {registration.check_in_date ? formatDate(registration.check_in_date) : '12 Mar 2026'}
                  </div>
                  <div className="text-[10px] text-[#059669] font-semibold flex items-center gap-1 mt-0.5">
                    <Clock className="w-2.5 h-2.5" /> 10:00 AM onwards
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#64748B]">Check-Out</div>
                  <div className="font-bold text-[#0F172A]">
                    {registration.check_out_date ? formatDate(registration.check_out_date) : '14 Mar 2026'}
                  </div>
                  <div className="text-[10px] text-[#64748B] font-medium flex items-center gap-1 mt-0.5">
                    <Clock className="w-2.5 h-2.5" /> Before 09:00 AM
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#475569] italic pt-1">
                Day Participant / Meal Pass Only (No Hostel Bed)
              </div>
            )}
          </div>

          {/* Meals & Stay Summary */}
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
            <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-bold flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-[#059669]" />
              <span>Accommodation &amp; Meal Plan</span>
            </div>
            <div className="flex items-center justify-between text-[#0F172A] pt-1">
              <span className="flex items-center gap-1 text-[#475569]">
                <BedDouble className="w-3.5 h-3.5" /> Stay Duration:
              </span>
              <span className="font-bold">
                {registration.accommodation_required ? `${registration.accommodation_days} Day(s)` : 'N/A'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#0F172A]">
              <span className="text-[#475569]">Meals Included:</span>
              <span className="font-mono font-bold text-[#059669]">
                {hasMeals
                  ? `B:${meals?.breakfast_quantity || 0} | L:${meals?.lunch_quantity || 0} | D:${meals?.dinner_quantity || 0}`
                  : 'None'}
              </span>
            </div>
          </div>
        </div>

        {/* E. Desk Verification Footer */}
        <div className="relative z-10 pt-3 border-t border-dashed border-[#CBD5E1] flex flex-col sm:flex-row items-center justify-between gap-2 text-[10px] text-[#64748B]">
          <span>Valid only for the named participant • Carry College ID Card at Check-In</span>
          <span className="font-mono font-semibold text-[#0F172A]">Support: +91 99807 45913</span>
        </div>
      </div>
    </div>
  );
};
