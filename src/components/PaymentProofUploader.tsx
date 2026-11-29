import React, { useState, useRef } from 'react';
import { 
  Upload, 
  FileCheck, 
  Eye, 
  Trash2, 
  RefreshCw, 
  Zap, 
  CheckCircle2, 
  Plus,
  X
} from 'lucide-react';
import { compressPaymentProof, formatBytes } from '../lib/imageCompressor';
import type { CompressedImageResult } from '../lib/imageCompressor';
import { uploadPaymentProofs, removePaymentProof } from '../lib/api';
import { PaymentProofLightbox } from './PaymentProofLightbox';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../lib/formatters';
import type { PaymentProof } from '../types';

interface PaymentProofUploaderProps {
  registrationId: string;
  referenceId?: string;
  existingProof?: PaymentProof;
  existingProofs?: PaymentProof[];
  onProofUpdated?: (proof?: PaymentProof) => void;
  onProofsUpdated?: (proofs: PaymentProof[]) => void;
  /** Whether upload is being done by coordinator in admin panel */
  isAdminMode?: boolean;
}

export const PaymentProofUploader: React.FC<PaymentProofUploaderProps> = ({
  registrationId,
  referenceId,
  existingProof,
  existingProofs,
  onProofUpdated,
  onProofsUpdated,
  isAdminMode = false,
}) => {
  const { success: toastSuccess, error: toastError } = useToast();

  const normalizeInitial = (): PaymentProof[] => {
    if (existingProofs && existingProofs.length > 0) return existingProofs;
    if (existingProof) return [existingProof];
    return [];
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [proofs, setProofs] = useState<PaymentProof[]>(normalizeInitial);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [removingIndex, setRemovingIndex] = useState<number | null>(null);
  const [queuedResults, setQueuedResults] = useState<CompressedImageResult[]>([]);
  const [lightboxProof, setLightboxProof] = useState<{ proof: PaymentProof; idx: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Sync if props change
  React.useEffect(() => {
    setProofs(normalizeInitial());
  }, [existingProof, existingProofs]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      toastError('Please select valid image files (PNG, JPG, or WebP).');
      return;
    }

    setIsCompressing(true);
    try {
      const compressedBatch: CompressedImageResult[] = [];
      for (const file of files) {
        const result = await compressPaymentProof(file, {
          maxWidth: 900,
          maxHeight: 1200,
          initialQuality: 0.68,
          minQuality: 0.45,
          targetMaxBytes: 50 * 1024, // 50 KB target per image
        });
        compressedBatch.push(result);
      }

      setQueuedResults((prev) => [...prev, ...compressedBatch]);
    } catch (err: any) {
      console.error('Image compression failed:', err);
      toastError(err.message || 'Failed to compress one or more images.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesSelected(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleRemoveQueued = (idx: number) => {
    setQueuedResults((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmUpload = async () => {
    if (queuedResults.length === 0) return;

    setIsUploading(true);
    try {
      const updatedProofs = await uploadPaymentProofs(
        registrationId,
        queuedResults,
        isAdminMode ? 'Uploaded and verified by coordinator' : 'Uploaded by participant'
      );

      const totalOrig = queuedResults.reduce((acc, r) => acc + r.originalSize, 0);
      const totalComp = queuedResults.reduce((acc, r) => acc + r.compressedSize, 0);
      const savedPct = totalOrig > 0 ? Math.max(0, (((totalOrig - totalComp) / totalOrig) * 100)).toFixed(1) : '0';

      setProofs(updatedProofs);
      setQueuedResults([]);

      toastSuccess(
        `${queuedResults.length} payment proof(s) saved! Compressed ${formatBytes(totalOrig)} ➔ ${formatBytes(totalComp)} (${savedPct}% saved).`
      );

      if (onProofsUpdated) onProofsUpdated(updatedProofs);
      if (onProofUpdated) onProofUpdated(updatedProofs[0]);
    } catch (err: any) {
      console.error('Upload proof failed:', err);
      toastError(err.message || 'Failed to save payment proofs in Supabase.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveProof = async (idx: number) => {
    if (!window.confirm('Are you sure you want to remove this payment proof?')) return;

    setRemovingIndex(idx);
    try {
      const remaining = await removePaymentProof(registrationId, idx);
      setProofs(remaining);
      toastSuccess('Payment proof removed successfully.');

      if (onProofsUpdated) onProofsUpdated(remaining);
      if (onProofUpdated) onProofUpdated(remaining[0]);
    } catch (err: any) {
      toastError(err.message || 'Failed to remove payment proof.');
    } finally {
      setRemovingIndex(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Hidden native multiple file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/heic,image/*"
        onChange={handleInputChange}
        className="hidden"
      />

      {/* 1. Stored Proofs Gallery */}
      {proofs.length > 0 && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#040E12] border border-[#00F5B8]/30 space-y-3 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-[#00F5B8]" />
              <span>Stored Payment Proofs ({proofs.length})</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" />
              <span>{proofs.length === 1 ? '1 Uploaded' : `${proofs.length} Uploaded`}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {proofs.map((p, idx) => (
              <div
                key={p.id || `${p.uploaded_at}_${idx}`}
                className="p-2.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 flex items-center gap-3"
              >
                {/* Thumbnail */}
                <div
                  onClick={() => setLightboxProof({ proof: p, idx })}
                  className="relative w-16 h-16 rounded-md overflow-hidden border border-[#00F5B8]/25 bg-black/60 cursor-pointer group flex-shrink-0"
                  title="Click to view full screen"
                >
                  <img
                    src={p.url}
                    alt={`Payment proof #${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <Eye className="w-4 h-4 text-[#00F5B8]" />
                  </div>
                </div>

                {/* Details + Actions */}
                <div className="flex-1 min-w-0 space-y-1.5 text-[11px]">
                  <div className="font-semibold text-[#F0FDF9] truncate">
                    Proof #{idx + 1} {p.compressed_size ? `(${Math.round(p.compressed_size / 1024)} KB)` : ''}
                  </div>
                  <div className="text-[10px] text-[#5A7E88] truncate">
                    {formatDateTime(p.uploaded_at)}
                  </div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setLightboxProof({ proof: p, idx })}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#040E12] border border-[#00F5B8]/30 text-[#00F5B8] text-[10px] font-semibold hover:bg-[#00F5B8]/15 transition-colors"
                    >
                      <Eye className="w-3 h-3" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveProof(idx)}
                      disabled={removingIndex === idx}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#040E12] border border-red-500/25 text-red-400 hover:bg-red-500/10 text-[10px] font-medium transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{removingIndex === idx ? '...' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Queued Compressed Images Ready to Save */}
      {queuedResults.length > 0 && (
        <div className="p-4 rounded-xl bg-[#040E12] border border-[#00F5B8]/40 space-y-3.5 animate-scale-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#00F5B8]" />
              <span>{queuedResults.length} Image(s) Compressed &amp; Queued</span>
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-[11px] font-semibold text-[#00F5B8] hover:underline flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add More
            </button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {queuedResults.map((res, idx) => (
              <div
                key={`${res.fileName}_${idx}`}
                className="p-2.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 flex items-center gap-3"
              >
                <img
                  src={res.dataUrl}
                  alt={res.fileName}
                  className="w-12 h-12 rounded object-cover border border-[#00F5B8]/25 flex-shrink-0"
                />
                <div className="flex-1 min-w-0 text-[11px]">
                  <div className="font-semibold text-[#F0FDF9] truncate">{res.fileName}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono text-red-400 line-through">{res.formattedOriginalSize}</span>
                    <span className="text-[#5A7E88]">➔</span>
                    <span className="font-mono text-[#00F5B8] font-bold">{res.formattedCompressedSize}</span>
                    <span className="px-1.5 py-0.2 rounded bg-[#00F5B8]/15 text-[#00F5B8] font-mono text-[10px] font-bold">
                      -{res.reductionPercentage}%
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveQueued(idx)}
                  className="p-1 text-[#9FB9C1] hover:text-red-400"
                  title="Remove from queue"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleConfirmUpload}
              disabled={isUploading}
              className="btn-primary flex-1 py-2.5 px-3 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 shadow-[0_0_16px_rgba(0,245,184,0.3)]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {isUploading
                  ? 'Storing in Supabase...'
                  : `Confirm & Save ${queuedResults.length} Proof${queuedResults.length > 1 ? 's' : ''}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setQueuedResults([])}
              disabled={isUploading}
              className="py-2.5 px-3 rounded-lg bg-[#061419] border border-white/20 text-[#9FB9C1] hover:text-[#F0FDF9] text-xs font-medium"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* 3. Multi-File Dropzone / Add More Button */}
      {queuedResults.length === 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`${
            proofs.length > 0 ? 'p-3.5' : 'p-5 sm:p-6'
          } rounded-xl border-2 border-dashed text-center cursor-pointer transition-all duration-200 group ${
            isDragOver
              ? 'border-[#00F5B8] bg-[#00F5B8]/10'
              : 'border-[#00F5B8]/25 hover:border-[#00F5B8]/60 bg-[#040E12]/80 hover:bg-[#061419]'
          }`}
        >
          {proofs.length > 0 ? (
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#00F5B8]">
              {isCompressing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Compressing selected images...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Add More Payment Proofs (Select 1 or Multiple Images)</span>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="w-12 h-12 rounded-xl bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] flex items-center justify-center mx-auto mb-2.5 group-hover:scale-110 group-hover:shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all">
                {isCompressing ? (
                  <RefreshCw className="w-6 h-6 animate-spin text-[#00F5B8]" />
                ) : (
                  <Upload className="w-6 h-6 text-[#00F5B8]" />
                )}
              </div>

              <div className="space-y-1">
                <h4 className="text-xs sm:text-sm font-bold text-[#F0FDF9]">
                  {isCompressing
                    ? 'Compressing Images with Engine...'
                    : 'Upload Payment Proof Screenshots (Multiple Supported)'}
                </h4>
                <p className="text-[11px] text-[#9FB9C1] max-w-sm mx-auto">
                  Click or drag-and-drop one or multiple payment receipts (GPay, PhonePe, Paytm, Bank Transfer).
                </p>
                <div className="pt-2 flex items-center justify-center gap-2 text-[10px] text-[#5A7E88]">
                  <span className="inline-flex items-center gap-1 text-[#00F5B8]">
                    <Zap className="w-3 h-3" />
                    <span>Auto-compressor shrinks 5MB+ to ~30KB each</span>
                  </span>
                  <span>•</span>
                  <span>PNG, JPG, WebP</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Lightbox Viewer */}
      {lightboxProof && (
        <PaymentProofLightbox
          isOpen={Boolean(lightboxProof)}
          onClose={() => setLightboxProof(null)}
          proof={lightboxProof.proof}
          title={`Payment Proof #${lightboxProof.idx + 1} - ${referenceId || 'Receipt'}`}
        />
      )}
    </div>
  );
};
