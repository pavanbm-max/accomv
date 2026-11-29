import React, { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FollowupStatusBadge } from '../components/FollowupStatusBadge';
import { LogoPlaceholder } from '../components/LogoPlaceholder';
import { getPreRegistration, performStaffCheckIn } from '../lib/api';
import { formatINR, formatDate, formatDateTime } from '../lib/formatters';
import type { PreRegistration } from '../types';
import jsQR from 'jsqr';
import confetti from 'canvas-confetti';
import { 
  QrCode, 
  Search, 
  Camera, 
  CameraOff, 
  UserCheck, 
  Lock, 
  Shield, 
  Building, 
  RefreshCw,
  KeyRound,
  AlertTriangle,
  LogOut,
  Upload,
  CheckCircle2,
  Clock,
  Calendar,
  Utensils,
  BedDouble,
  Users,
  Phone,
  Mail,
  MapPin,
  Aperture
} from 'lucide-react';

/**
 * Parses a scanned QR string (URL or Reference ID) into { referenceId, memberIndex }
 */
function parseScannedQrPayload(raw: string): { referenceId: string; memberIndex: number } {
  const trimmed = raw.trim();
  let ref = trimmed;
  let memberIdx = 0;

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const memberParam = url.searchParams.get('member');
      if (memberParam !== null && !Number.isNaN(Number(memberParam))) {
        memberIdx = Math.max(0, parseInt(memberParam, 10));
      }
      const segments = url.pathname.split('/').filter(Boolean);
      const lastSegment = segments[segments.length - 1] || '';
      if (lastSegment) ref = lastSegment;
    }
  } catch {
    // Not a URL, treat as raw reference ID
  }

  // Handle -M2, -M3 suffix (where M2 = memberIndex 1, M3 = memberIndex 2)
  const memberSuffixMatch = ref.toUpperCase().match(/^(.+)-M(\d+)$/);
  if (memberSuffixMatch) {
    ref = memberSuffixMatch[1];
    const mNum = parseInt(memberSuffixMatch[2], 10);
    if (mNum >= 2) {
      memberIdx = mNum - 1;
    }
  }

  return { referenceId: ref.toUpperCase(), memberIndex: memberIdx };
}

export const QrScanPage: React.FC = () => {
  const { scanToken: routeToken } = useParams<{ scanToken?: string }>();
  const [searchParams] = useSearchParams();
  const { isStaff, profile, user, signIn, signOut, loading: authLoading } = useAuth();
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();

  // Authentication form state for unauthenticated desk visitors
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authenticating, setAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Scanner & Lookup State
  const initialMemberParam = Number(searchParams.get('member') || 0);
  const [inputToken, setInputToken] = useState(routeToken || '');
  const [activeToken, setActiveToken] = useState(routeToken || '');
  const [activeMemberIndex, setActiveMemberIndex] = useState<number>(
    Number.isNaN(initialMemberParam) ? 0 : Math.max(0, initialMemberParam)
  );
  const [lookupTick, setLookupTick] = useState(0);
  const [registration, setRegistration] = useState<PreRegistration | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  // Live Camera Scanner State
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializingCamera, setIsInitializingCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const snapInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const cameraActiveRef = useRef(false);
  const lastScanTimeRef = useRef(0);

  // Audio confirmation chime
  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // AudioContext unavailable
    }
  };

  // Lookup registration whenever activeToken changes
  useEffect(() => {
    if (!activeToken || !isStaff) return;

    async function lookupToken() {
      setLoading(true);
      try {
        const parsed = parseScannedQrPayload(activeToken);
        const data = await getPreRegistration(parsed.referenceId);
        setRegistration(data);
        if (parsed.memberIndex > 0) {
          setActiveMemberIndex(parsed.memberIndex);
        }
      } catch (err: any) {
        setRegistration(null);
        toastError(err.message || 'Registration not found for the scanned QR or Reference ID.');
      } finally {
        setLoading(false);
      }
    }

    lookupToken();
  }, [activeToken, lookupTick, isStaff, toastError]);

  // Attach stream when cameraActive becomes true
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {});
      if (!animationFrameRef.current) {
        animationFrameRef.current = requestAnimationFrame(scanLoop);
      }
    }
  }, [cameraActive]);

  // Stop camera on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const stopCamera = () => {
    cameraActiveRef.current = false;
    setCameraActive(false);
    setIsInitializingCamera(false);
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const handleDecodedQr = (rawValue: string) => {
    const parsed = parseScannedQrPayload(rawValue);
    playBeep();
    setInputToken(parsed.referenceId);
    setActiveMemberIndex(parsed.memberIndex);
    setActiveToken(parsed.referenceId);
    setLookupTick((t) => t + 1);
    toastInfo(`QR Scanned: ${parsed.referenceId}${parsed.memberIndex > 0 ? ` (Member #${parsed.memberIndex + 1})` : ''}`);
  };

  const scanLoop = () => {
    if (!cameraActiveRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });

        const now = Date.now();
        if (code && code.data && now - lastScanTimeRef.current > 2000) {
          lastScanTimeRef.current = now;
          handleDecodedQr(code.data);
          stopCamera();
          return;
        }
      }
    }

    animationFrameRef.current = requestAnimationFrame(scanLoop);
  };

  const startCamera = async () => {
    setCameraError(null);
    setIsInitializingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      cameraActiveRef.current = true;
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Please allow camera access or use the Upload / Snap QR Image option.'
          : 'Unable to access live camera. Please use the Upload / Snap QR Image option below.'
      );
    } finally {
      setIsInitializingCamera(false);
    }
  };

  // Decode QR from uploaded image or camera snap
  const handleImageQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Scale down very large camera snaps for fast, accurate jsQR decoding
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);

        const imageData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });

        if (code && code.data) {
          handleDecodedQr(code.data);
        } else {
          toastError('No valid QR code found in that image. Please try a clearer photo or enter the Reference ID manually.');
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputToken.trim()) return;
    const parsed = parseScannedQrPayload(inputToken);
    setActiveMemberIndex(parsed.memberIndex);
    setActiveToken(parsed.referenceId);
    setLookupTick((t) => t + 1);
  };

  const handleCheckIn = async () => {
    if (!registration || !user) return;
    setCheckingIn(true);
    try {
      const result = await performStaffCheckIn(
        registration.reference_id,
        activeMemberIndex,
        user.id,
        profile?.full_name || user.email || 'Staff Coordinator'
      );

      setRegistration(result.registration);
      if (result.success) {
        playBeep();
        toastSuccess(result.message);
        try {
          confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 }, colors: ['#00F5B8', '#34D399'] });
        } catch {}
      } else if (result.alreadyCheckedIn) {
        toastInfo(result.message);
      }
    } catch (err: any) {
      toastError(err.message || 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthenticating(true);
    try {
      const res = await signIn(authEmail.trim(), authPassword);
      if (res?.error) {
        setAuthError(res.error);
      } else {
        toastSuccess('Authenticated for Scanning Desk.');
      }
    } catch (err: any) {
      setAuthError(err.message || 'Invalid staff credentials.');
    } finally {
      setAuthenticating(false);
    }
  };

  // Loading auth state
  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <div className="w-8 h-8 rounded-full border-2 border-[#00F5B8] border-t-transparent animate-spin" />
      </div>
    );
  }

  // Gate: Only accessible to authenticated Staff & Admin
  if (!isStaff) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
        <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-[#061419]/90 backdrop-blur-xl border border-[#00F5B8]/25 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold font-heading text-[#F0FDF9]">
              Staff &amp; Admin Scanning Desk
            </h1>
            <p className="text-xs text-[#9FB9C1]">
              Restricted access. Sign in with your staff or administrator credentials to verify QR passes and perform check-in.
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleStaffLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#9FB9C1]">Staff / Admin Email</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="coordinator@university.edu"
                className="w-full h-10 px-3 rounded-lg border border-[#00F5B8]/20 bg-[#040E12] text-sm text-[#F0FDF9] focus:border-[#00F5B8] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#9FB9C1]">Password</label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 px-3 rounded-lg border border-[#00F5B8]/20 bg-[#040E12] text-sm text-[#F0FDF9] focus:border-[#00F5B8] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={authenticating}
              className="btn-primary w-full py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{authenticating ? 'Signing In...' : 'Unlock Scanning Desk'}</span>
            </button>
          </form>

          <div className="text-center pt-2 border-t border-[#00F5B8]/15">
            <Link to="/" className="text-xs text-[#9FB9C1] hover:text-[#00F5B8]">
              ← Return to Pre-Registration Homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Compute target participant details from registration + activeMemberIndex
  const isTeam = Boolean(registration?.is_team && registration?.team_members && registration.team_members.length > 0);
  const teammate =
    activeMemberIndex > 0 && registration?.team_members
      ? registration.team_members[activeMemberIndex - 1]
      : null;

  const targetName = teammate ? teammate.fullName : registration?.full_name || '';
  const targetMobile = teammate ? teammate.mobile : registration?.mobile || '';
  const targetEmail = teammate?.email && teammate.email.includes('@') ? teammate.email : registration?.email || '';
  const targetGender = teammate?.gender || registration?.gender || 'Male';
  const targetBlock = targetGender === 'Female' ? 'Girls Hostel Block' : 'Boys Hostel Block';
  const targetRole = isTeam
    ? activeMemberIndex === 0
      ? 'Team Lead'
      : `Team Member #${activeMemberIndex + 1}`
    : 'Individual Participant';
  const passRefId =
    registration && activeMemberIndex > 0
      ? `${registration.reference_id}-M${activeMemberIndex + 1}`
      : registration?.reference_id || '';

  const currentStatus = registration?.admin_followup?.followup_status || 'Pending Contact';
  const isPaid = currentStatus === 'Paid' || currentStatus === 'Confirmed';

  const memberKey = activeMemberIndex > 0 ? `member_${activeMemberIndex}` : 'lead';
  const currentCheckIn = registration?.admin_followup?.check_ins?.[memberKey];

  return (
    <div className="min-h-[calc(100vh-4rem)] py-6 sm:py-8 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6 text-[#F0FDF9]">
      {/* Desk Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#00F5B8]/15">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-heading text-[#F0FDF9]">
              Hostel Check-In Scanning Desk
            </h1>
            <p className="text-xs text-[#9FB9C1]">
              Logged in as <strong className="text-[#00F5B8]">{profile?.full_name || user?.email}</strong> ({profile?.role})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/registrations"
            className="px-3 py-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:bg-[#00F5B8]/10 transition-colors"
          >
            Back to Registrations
          </Link>
          <button
            onClick={signOut}
            className="p-2 rounded-lg bg-[#061419] border border-red-500/20 text-[#9FB9C1] hover:text-red-400 transition-colors"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Desk Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT: Scanner Controls (Camera + Upload + Snap + Manual Search) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-[#061419]/85 border border-[#00F5B8]/25 space-y-4 shadow-xl">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-2">
              <Camera className="w-4 h-4" />
              <span>QR Pass Scanner</span>
            </h2>

            {/* Hidden File Inputs for Upload and Mobile Snap */}
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageQrUpload}
              className="hidden"
            />
            <input
              ref={snapInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageQrUpload}
              className="hidden"
            />

            {/* Live Camera Viewport */}
            {cameraActive ? (
              <div className="relative rounded-xl overflow-hidden bg-black border-2 border-[#00F5B8] aspect-square">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                {/* Targeting Reticle */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="w-48 h-48 border-2 border-[#00F5B8] rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-red-600/90 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Stop Camera</span>
                </button>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#040E12] border border-dashed border-[#00F5B8]/25 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-[#00F5B8]/10 border border-[#00F5B8]/25 text-[#00F5B8] flex items-center justify-center mx-auto">
                  <QrCode className="w-6 h-6" />
                </div>
                <div className="text-xs text-[#9FB9C1]">
                  Use your device camera, snap a photo, or upload a participant&apos;s QR pass screenshot.
                </div>

                {cameraError && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300">
                    {cameraError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={isInitializingCamera}
                    className="btn-primary w-full py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{isInitializingCamera ? 'Starting Camera...' : 'Start Live Camera Scanner'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => snapInputRef.current?.click()}
                      className="py-2 px-3 rounded-lg bg-[#061419] border border-[#00F5B8]/30 text-[#00F5B8] text-xs font-semibold hover:bg-[#00F5B8]/10 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Aperture className="w-3.5 h-3.5" />
                      <span>Snap QR</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="py-2 px-3 rounded-lg bg-[#061419] border border-[#00F5B8]/30 text-[#00F5B8] text-xs font-semibold hover:bg-[#00F5B8]/10 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload QR</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Manual Reference ID Search */}
            <form onSubmit={handleManualSearch} className="pt-3 border-t border-[#00F5B8]/15 space-y-2">
              <label className="block text-[11px] font-semibold text-[#9FB9C1] uppercase tracking-wider">
                Or Lookup by Reference ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputToken}
                  onChange={(e) => setInputToken(e.target.value)}
                  placeholder="e.g. PRE-2026-123456 or -M2"
                  className="flex-1 h-10 px-3 rounded-lg border border-[#00F5B8]/25 bg-[#040E12] text-xs font-mono text-[#F0FDF9] placeholder:text-[#5A7E88] focus:border-[#00F5B8] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 h-10 rounded-lg bg-[#00F5B8] text-[#021713] font-bold text-xs flex items-center gap-1.5 hover:bg-[#5EE5BC] transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Find</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* RIGHT: Scanned Participant Details & Check-In Verification */}
        <div className="lg:col-span-7">
          {loading ? (
            <div className="p-12 rounded-2xl bg-[#061419]/85 border border-[#00F5B8]/20 text-center space-y-3">
              <RefreshCw className="w-7 h-7 text-[#00F5B8] animate-spin mx-auto" />
              <div className="text-xs text-[#9FB9C1]">Verifying pass details from Supabase...</div>
            </div>
          ) : !registration ? (
            <div className="p-10 rounded-2xl bg-[#061419]/85 border border-[#00F5B8]/20 text-center space-y-3">
              <Shield className="w-10 h-10 text-[#5A7E88] mx-auto" />
              <h3 className="text-base font-bold text-[#F0FDF9]">Ready to Scan</h3>
              <p className="text-xs text-[#9FB9C1] max-w-sm mx-auto">
                Scan a participant&apos;s QR Pass using the camera, upload/snap a QR image, or enter their Reference ID to view check-in dates, timings, hostel block, and verify entry.
              </p>
            </div>
          ) : (
            <div className="p-5 sm:p-6 rounded-2xl bg-[#061419]/90 border border-[#00F5B8]/30 space-y-5 shadow-2xl">
              {/* Top Pass Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#00F5B8]/15">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-lg font-bold text-[#00F5B8]">{passRefId}</span>
                    <span className="px-2 py-0.5 rounded bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] text-[10px] font-bold uppercase">
                      {targetRole}
                    </span>
                  </div>
                  <div className="text-xl font-bold text-[#F0FDF9] mt-1">{targetName}</div>
                  <div className="text-xs text-[#9FB9C1] mt-0.5 flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-[#00F5B8]" />
                    <span>{registration.college}</span>
                    {registration.event_category && <span>• {registration.event_category}</span>}
                  </div>
                </div>

                <div className="flex flex-col sm:items-end gap-1.5">
                  <FollowupStatusBadge status={currentStatus} />
                  <span className="font-mono text-xs text-[#9FB9C1]">
                    Total: <strong className="text-[#F0FDF9]">{formatINR(registration.total_estimated_amount)}</strong>
                  </span>
                </div>
              </div>

              {/* Team Member Switcher (if Team Registration) */}
              {isTeam && registration.team_members && (
                <div className="p-3 rounded-xl bg-[#040E12] border border-[#00F5B8]/20 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9FB9C1] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#00F5B8]" />
                    <span>Team: {registration.team_name || 'Group Pass'} ({1 + registration.team_members.length} Members)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveMemberIndex(0)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        activeMemberIndex === 0
                          ? 'bg-[#00F5B8] text-[#021713]'
                          : 'bg-[#061419] text-[#9FB9C1] hover:text-[#F0FDF9] border border-white/10'
                      }`}
                    >
                      1. {registration.full_name} (Lead)
                      {registration.admin_followup?.check_ins?.['lead'] ? ' ✓' : ''}
                    </button>
                    {registration.team_members.map((tm, idx) => {
                      const mKey = `member_${idx + 1}`;
                      const checked = Boolean(registration.admin_followup?.check_ins?.[mKey]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveMemberIndex(idx + 1)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                            activeMemberIndex === idx + 1
                              ? 'bg-[#00F5B8] text-[#021713]'
                              : 'bg-[#061419] text-[#9FB9C1] hover:text-[#F0FDF9] border border-white/10'
                          }`}
                        >
                          {idx + 2}. {tm.fullName}
                          {checked ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Check-In Date, Timings & Hostel Allocation Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#040E12] border border-[#00F5B8]/15 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Check-In &amp; Check-Out Timings</span>
                  </div>
                  {registration.accommodation_required ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-[#5A7E88]">Check-In Date</span>
                        <div className="font-bold text-[#F0FDF9]">
                          {registration.check_in_date ? formatDate(registration.check_in_date) : '12 Mar 2026'}
                        </div>
                        <div className="text-[10px] text-[#00F5B8] flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" /> 10:00 AM onwards
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#5A7E88]">Check-Out Date</span>
                        <div className="font-bold text-[#F0FDF9]">
                          {registration.check_out_date ? formatDate(registration.check_out_date) : '14 Mar 2026'}
                        </div>
                        <div className="text-[10px] text-[#9FB9C1] flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" /> Before 09:00 AM
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[#9FB9C1] italic">Day Participant / Meals Only</div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[#040E12] border border-[#00F5B8]/15 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Hostel Block &amp; Contact</span>
                  </div>
                  <div className="space-y-1">
                    <div className="font-bold text-[#F0FDF9]">
                      {targetGender} • <span className="text-[#00F5B8]">{targetBlock}</span>
                    </div>
                    <div className="font-mono text-[#9FB9C1] flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-[#5A7E88]" /> +91 {targetMobile}
                    </div>
                    <div className="text-[#9FB9C1] truncate flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-[#5A7E88]" /> {targetEmail}
                    </div>
                  </div>
                </div>
              </div>

              {/* Meals & Accommodation Summary */}
              <div className="p-3.5 rounded-xl bg-[#040E12] border border-[#00F5B8]/15 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <BedDouble className="w-4 h-4 text-[#00F5B8]" />
                  <span className="text-[#9FB9C1]">Stay:</span>
                  <strong className="text-[#F0FDF9]">
                    {registration.accommodation_required ? `${registration.accommodation_days} Day(s)` : 'No Stay'}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <Utensils className="w-4 h-4 text-[#00F5B8]" />
                  <span className="text-[#9FB9C1]">Meals:</span>
                  <strong className="font-mono text-[#00F5B8]">
                    B:{registration.meal_requirements?.breakfast_quantity || 0} | L:{registration.meal_requirements?.lunch_quantity || 0} | D:{registration.meal_requirements?.dinner_quantity || 0}
                  </strong>
                </div>
              </div>

              {/* Check-In Action Box */}
              {!isPaid ? (
                <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/35 flex items-start gap-3 text-xs text-red-200">
                  <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-red-300 text-sm">Check-In Blocked: Payment Not Completed</div>
                    <p className="mt-1">
                      Current status is <strong>{currentStatus}</strong>. Please verify payment and mark status as <strong>Paid</strong> in the Admin Registrations panel before checking this participant in.
                    </p>
                  </div>
                </div>
              ) : currentCheckIn ? (
                <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-start gap-3 text-xs text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-emerald-300 text-sm">Already Checked In</div>
                    <p className="mt-1">
                      <strong>{currentCheckIn.member_name}</strong> was checked in on{' '}
                      <strong>{formatDateTime(currentCheckIn.checked_in_at)}</strong> by{' '}
                      <strong>{currentCheckIn.checked_in_by_name || 'Staff'}</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleCheckIn}
                  disabled={checkingIn}
                  className="btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(0,245,184,0.35)]"
                >
                  <UserCheck className="w-5 h-5" />
                  <span>
                    {checkingIn ? 'Recording Check-In...' : `Confirm & Check-In ${targetName}`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
