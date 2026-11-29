import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Download, RotateCw, FileCheck } from 'lucide-react';
import { formatDateTime } from '../lib/formatters';
import type { PaymentProof } from '../types';

interface PaymentProofLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  proof: PaymentProof;
  title?: string;
}

export const PaymentProofLightbox: React.FC<PaymentProofLightboxProps> = ({
  isOpen,
  onClose,
  proof,
  title = 'Payment Proof Voucher',
}) => {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setScale(1);
      setRotation(0);
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = proof.url;
    link.download = proof.file_name || `payment_proof_${Date.now()}.webp`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      {/* Container Card */}
      <div className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-[#040E12] border border-[#00F5B8]/30 shadow-[0_0_50px_rgba(0,0,0,0.85)] overflow-hidden">
        
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#00F5B8]/15 bg-[#03090C]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center border border-[#00F5B8]/30">
              <FileCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F0FDF9]">{title}</h3>
              <p className="text-[11px] text-[#9FB9C1]">
                Uploaded: {formatDateTime(proof.uploaded_at)}
                {proof.compressed_size ? ` • ${Math.round(proof.compressed_size / 1024)} KB (WebP)` : ''}
              </p>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
              title="Zoom out"
              className="p-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#00F5B8] hover:border-[#00F5B8]/50 transition-colors"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-mono text-[#5A7E88] min-w-[36px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(3, s + 0.25))}
              title="Zoom in"
              className="p-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#00F5B8] hover:border-[#00F5B8]/50 transition-colors"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              title="Rotate"
              className="p-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#00F5B8] hover:border-[#00F5B8]/50 transition-colors"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="Download image"
              className="p-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#00F5B8] hover:border-[#00F5B8]/50 transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
            <div className="w-px h-6 bg-[#00F5B8]/15 mx-1" />
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 rounded-lg bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#F87171] hover:border-red-500/50 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Display Area with Pan/Zoom */}
        <div className="flex-1 min-h-[300px] max-h-[75vh] overflow-auto p-4 flex items-center justify-center bg-[#020608]/90">
          <img
            src={proof.url}
            alt="Payment Proof Screenshot"
            style={{
              transform: `scale(${scale}) rotate(${rotation}deg)`,
              transformOrigin: 'center center',
              transition: 'transform 0.15s ease-out',
            }}
            className="max-w-full max-h-[68vh] object-contain rounded-lg shadow-lg border border-[#00F5B8]/15 select-none"
          />
        </div>

        {/* Footer info bar */}
        {proof.reduction_percentage !== undefined && (
          <div className="px-5 py-2.5 bg-[#03090C] border-t border-[#00F5B8]/15 flex items-center justify-between text-xs text-[#9FB9C1]">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#00F5B8]" />
              <span>Optimized with Antigravity Compressor Engine</span>
            </span>
            <span className="font-mono text-[#00F5B8] font-semibold">
              {proof.reduction_percentage}% smaller than original
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
