import React, { useState, useRef } from 'react';
import { 
  Upload, 
  FileCheck, 
  Eye, 
  Trash2, 
  RefreshCw, 
  Zap, 
  CheckCircle2, 
  AlertCircle,
  FileImage,
  Download
} from 'lucide-react';
import { compressPaymentProof, formatBytes } from '../lib/imageCompressor';
import type { CompressedImageResult } from '../lib/imageCompressor';
import { uploadPaymentProof, removePaymentProof } from '../lib/api';
import { PaymentProofLightbox } from './PaymentProofLightbox';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../lib/formatters';
import type { PaymentProof } from '../types';

interface PaymentProofUploaderProps {
  registrationId: string;
  referenceId?: string;
  existingProof?: PaymentProof;
  onProofUpdated?: (proof?: PaymentProof) => void;
  /** Whether upload is being done by coordinator in admin panel */
  isAdminMode?: boolean;
}

export const PaymentProofUploader: React.FC<PaymentProofUploaderProps> = ({
  registrationId,
  referenceId,
  existingProof,
  onProofUpdated,
  isAdminMode = false,
}) => {
  const { success: toastSuccess, error: toastError } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [proof, setProof] = useState<PaymentProof | undefined>(existingProof);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [compressionResult, setCompressionResult] = useState<CompressedImageResult | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Sync if prop changes
  React.useEffect(() => {
    setProof(existingProof);
  }, [existingProof]);

  const handleFileSelected = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toastError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }

    setIsCompressing(true);
    setCompressionResult(null);

    try {
      const result = await compressPaymentProof(file, {
        maxWidth: 900,
        maxHeight: 1200,
        initialQuality: 0.68,
        minQuality: 0.45,
        targetMaxBytes: 50 * 1024, // 50 KB target
      });

      setCompressionResult(result);
    } catch (err: any) {
      console.error('Image compression failed:', err);
      toastError(err.message || 'Failed to compress image. Please try again.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileSelected(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileSelected(file);
    }
  };

  const handleConfirmUpload = async () => {
    if (!compressionResult) return;

    setIsUploading(true);
    try {
      const updatedProof = await uploadPaymentProof(
        registrationId,
        compressionResult,
        isAdminMode ? 'Uploaded and verified by coordinator' : 'Uploaded by participant'
      );

      setProof(updatedProof);
      setCompressionResult(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      
      toastSuccess(
        `Payment proof saved! Compressed from ${compressionResult.formattedOriginalSize} to ${compressionResult.formattedCompressedSize} (${compressionResult.reductionPercentage}% saved).`
      );

      if (onProofUpdated) {
        onProofUpdated(updatedProof);
      }
    } catch (err: any) {
      console.error('Upload proof failed:', err);
      toastError(err.message || 'Failed to save payment proof in Supabase.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveProof = async () => {
    if (!window.confirm('Are you sure you want to remove this payment proof?')) return;

    setIsRemoving(true);
    try {
      await removePaymentProof(registrationId);
      setProof(undefined);
      setCompressionResult(null);
      toastSuccess('Payment proof removed successfully.');

      if (onProofUpdated) {
        onProofUpdated(undefined);
      }
    } catch (err: any) {
      toastError(err.message || 'Failed to remove payment proof.');
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/*"
        onChange={handleInputChange}
        className="hidden"
      />

      {/* Case 1: Existing Proof Display */}
      {proof && !compressionResult && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#040E12] border border-[#00F5B8]/30 space-y-3 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-[#00F5B8]" />
              <span>Payment Proof Verified &amp; Stored</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" />
              <span>Uploaded</span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3.5 pt-1">
            {/* Thumbnail with click to open lightbox */}
            <div 
              onClick={() => setIsLightboxOpen(true)}
              className="relative w-full sm:w-28 h-28 rounded-lg overflow-hidden border border-[#00F5B8]/25 bg-black/60 cursor-pointer group flex-shrink-0"
              title="Click to view full screen"
            >
              <img
                src={proof.url}
                alt="Payment proof receipt"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Eye className="w-5 h-5 text-[#00F5B8]" />
              </div>
            </div>

            {/* Metadata and Actions */}
            <div className="flex-1 space-y-2 text-xs w-full">
              <div className="text-[11px] text-[#9FB9C1] space-y-0.5">
                <div>
                  <span className="text-[#5A7E88]">Recorded: </span>
                  <span className="text-[#F0FDF9] font-medium">{formatDateTime(proof.uploaded_at)}</span>
                </div>
                {proof.compressed_size ? (
                  <div>
                    <span className="text-[#5A7E88]">Storage Size: </span>
                    <span className="font-mono text-[#00F5B8] font-bold">
                      {Math.round(proof.compressed_size / 1024)} KB
                    </span>
                    {proof.reduction_percentage !== undefined && (
                      <span className="text-[10px] text-[#38BDF8] ml-1.5">
                        ({proof.reduction_percentage}% compression)
                      </span>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#061419] border border-[#00F5B8]/30 text-[#00F5B8] text-[11px] font-semibold hover:bg-[#00F5B8]/15 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Proof</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#061419] border border-white/15 text-[#9FB9C1] hover:text-[#F0FDF9] text-[11px] font-medium hover:border-white/30 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Replace</span>
                </button>

                <button
                  type="button"
                  onClick={handleRemoveProof}
                  disabled={isRemoving}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#061419] border border-red-500/25 text-red-400 hover:text-red-300 text-[11px] font-medium hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isRemoving ? 'Removing...' : 'Delete'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Case 2: New Image Selected & Compressed -> Ready to Save */}
      {compressionResult && (
        <div className="p-4 rounded-xl bg-[#040E12] border border-[#00F5B8]/40 space-y-3.5 animate-scale-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00F5B8] flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#00F5B8]" />
              <span>Compressed &amp; Ready to Store</span>
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#00F5B8]/20 text-[#00F5B8] border border-[#00F5B8]/40">
              {compressionResult.reductionPercentage}% Smaller
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3.5">
            <div className="w-full sm:w-28 h-28 rounded-lg overflow-hidden border border-[#00F5B8]/30 bg-black/60 flex-shrink-0">
              <img
                src={compressionResult.dataUrl}
                alt="Compressed preview"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 space-y-2 text-xs w-full">
              {/* Size Comparison Badge */}
              <div className="p-2.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#9FB9C1]">Original Image:</span>
                  <span className="font-mono text-red-400 line-through">
                    {compressionResult.formattedOriginalSize}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#00F5B8] font-semibold">Engine Compressed:</span>
                  <span className="font-mono text-[#00F5B8] font-bold">
                    {compressionResult.formattedCompressedSize} ({compressionResult.mimeType.split('/')[1]?.toUpperCase()})
                  </span>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmUpload}
                  disabled={isUploading}
                  className="btn-primary flex-1 py-2 px-3 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 shadow-[0_0_16px_rgba(0,245,184,0.3)]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploading ? 'Storing in Supabase...' : 'Confirm & Save Proof'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCompressionResult(null)}
                  disabled={isUploading}
                  className="py-2 px-3 rounded-lg bg-[#061419] border border-white/20 text-[#9FB9C1] hover:text-[#F0FDF9] text-xs font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Case 3: Empty Dropzone / Upload Trigger */}
      {!proof && !compressionResult && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`p-5 sm:p-6 rounded-xl border-2 border-dashed text-center cursor-pointer transition-all duration-200 group ${
            isDragOver
              ? 'border-[#00F5B8] bg-[#00F5B8]/10'
              : 'border-[#00F5B8]/25 hover:border-[#00F5B8]/60 bg-[#040E12]/80 hover:bg-[#061419]'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] flex items-center justify-center mx-auto mb-2.5 group-hover:scale-110 group-hover:shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all">
            {isCompressing ? (
              <RefreshCw className="w-6 h-6 animate-spin text-[#00F5B8]" />
            ) : (
              <Upload className="w-6 h-6 text-[#00F5B8]" />
            )}
          </div>

          <div className="space-y-1">
            <h4 className="text-xs sm:text-sm font-bold text-[#F0FDF9]">
              {isCompressing ? 'Compressing Proof with Engine...' : 'Upload Payment Proof Voucher / Screenshot'}
            </h4>
            <p className="text-[11px] text-[#9FB9C1] max-w-sm mx-auto">
              Click or drag-and-drop payment receipt (GPay, PhonePe, Paytm, Bank Transfer).
            </p>
            <div className="pt-2 flex items-center justify-center gap-2 text-[10px] text-[#5A7E88]">
              <span className="inline-flex items-center gap-1 text-[#00F5B8]">
                <Zap className="w-3 h-3" />
                <span>Auto-compressor shrinks 5MB+ to ~30KB</span>
              </span>
              <span>•</span>
              <span>PNG, JPG, WebP</span>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Viewer */}
      {proof && (
        <PaymentProofLightbox
          isOpen={isLightboxOpen}
          onClose={() => setIsLightboxOpen(false)}
          proof={proof}
          title={`Payment Proof - ${referenceId || 'Receipt'}`}
        />
      )}
    </div>
  );
};
