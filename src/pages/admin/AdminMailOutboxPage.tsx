import React, { useState, useEffect } from 'react';
import { getMailOutboxItems, sendQrPassEmails } from '../../lib/api';
import { formatDateTime } from '../../lib/formatters';
import { useToast } from '../../context/ToastContext';
import type { EmailOutboxItem } from '../../types';
import {
  Mail,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Send,
  AlertTriangle,
  Clock,
} from 'lucide-react';

export const AdminMailOutboxPage: React.FC = () => {
  const { success: toastSuccess, error: toastError } = useToast();

  const [items, setItems] = useState<EmailOutboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'pending' | 'failed'>('all');
  const [resendingId, setResendingId] = useState<string | null>(null);

  const loadOutbox = async (forceRefresh = false, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await getMailOutboxItems(forceRefresh);
      setItems(data);
    } catch (err: any) {
      if (!silent) toastError(err?.message || 'Failed to load mail outbox.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOutbox(true, false);
    const interval = setInterval(() => loadOutbox(true, true), 15000);
    const onFocus = () => loadOutbox(true, true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const handleResend = async (item: EmailOutboxItem) => {
    setResendingId(item.id);
    try {
      const res = await sendQrPassEmails(item.registration_id, item.reference_id);
      if (res.smtpDelivered) {
        toastSuccess(`Sent QR Pass email to ${item.to_email}!`);
      } else {
        toastError(res.message || 'SMTP dispatch failed.');
      }
      await loadOutbox(true, true);
    } catch (err: any) {
      toastError(err?.message || 'Unable to resend email.');
    } finally {
      setResendingId(null);
    }
  };

  const filtered = items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        item.reference_id.toLowerCase().includes(q) ||
        item.participant_name.toLowerCase().includes(q) ||
        item.to_email.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const sentCount = items.filter((i) => i.status === 'sent').length;
  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;

  return (
    <div className="space-y-5 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#00F5B8]/15">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold font-heading text-[#F0FDF9] flex items-center gap-2.5">
            <Mail className="w-6 h-6 text-[#00F5B8]" />
            <span>Mail Outbox</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#9FB9C1] mt-1">
            Auto-refreshes every 15s • Track SMTP email delivery status and send/resend QR passes.
          </p>
        </div>

        <button
          onClick={() => loadOutbox(true, false)}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:bg-[#081F28] transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
          <div className="text-[11px] text-[#9FB9C1] font-medium">Total Paid / Queued</div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-[#F0FDF9] mt-1 tabular-nums">
            {items.length}
          </div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#061419]/80 border border-emerald-500/25">
          <div className="text-[11px] text-emerald-300 font-medium">Delivered (Sent)</div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-400 mt-1 tabular-nums">
            {sentCount}
          </div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#061419]/80 border border-amber-500/25">
          <div className="text-[11px] text-amber-300 font-medium">Pending Send</div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-amber-400 mt-1 tabular-nums">
            {pendingCount}
          </div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-xl bg-[#061419]/80 border border-red-500/25">
          <div className="text-[11px] text-red-300 font-medium">Failed</div>
          <div className="text-xl sm:text-2xl font-bold font-mono text-red-400 mt-1 tabular-nums">
            {failedCount}
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5A7E88] absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Reference ID, name, or email..."
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#00F5B8]/20 bg-[#051117] text-xs text-[#F0FDF9] placeholder:text-[#5A7E88] focus:border-[#00F5B8] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'sent', 'pending', 'failed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg text-xs font-semibold capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-[#00F5B8] text-[#021713]'
                  : 'bg-[#040E12] text-[#9FB9C1] hover:text-[#F0FDF9] border border-white/10'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Content: Mobile Cards (< md) & Desktop Table (md+) */}
      {loading ? (
        <div className="p-10 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 text-center text-xs text-[#9FB9C1]">
          Loading mail outbox logs...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 text-center text-xs text-[#9FB9C1]">
          No email dispatch records found yet. Emails appear here automatically when a registration is marked as Paid.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#061419]/90 border border-[#00F5B8]/20 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#00F5B8]">{item.reference_id}</span>
                  {item.status === 'sent' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Sent
                    </span>
                  ) : item.status === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold">
                      <Clock className="w-3 h-3" /> Pending Send
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-red-300 text-[10px] font-bold">
                      <XCircle className="w-3 h-3" /> Failed
                    </span>
                  )}
                </div>

                <div>
                  <div className="font-semibold text-[#F0FDF9] text-sm">{item.participant_name}</div>
                  <div className="text-[11px] text-[#9FB9C1]">{item.role} • {item.to_email}</div>
                </div>

                {item.error && (
                  <div className="p-2 rounded bg-red-500/10 border border-red-500/25 text-[11px] text-red-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                    <span>{item.error}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[#00F5B8]/10">
                  <span className="text-[10px] text-[#5A7E88]">{formatDateTime(item.sent_at)}</span>
                  <button
                    type="button"
                    onClick={() => handleResend(item)}
                    disabled={resendingId === item.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#040E12] border border-[#00F5B8]/30 text-[#00F5B8] text-xs font-semibold"
                  >
                    <Send className="w-3 h-3" />
                    <span>{resendingId === item.id ? 'Sending...' : 'Resend'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#040E12] text-[#9FB9C1] uppercase tracking-wider font-semibold border-b border-[#00F5B8]/15">
                    <th className="py-3 px-4">Reference ID</th>
                    <th className="py-3 px-4">Participant &amp; Role</th>
                    <th className="py-3 px-4">Recipient Email</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Sent At</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00F5B8]/10">
                  {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-[#00F5B8]/[0.04]">
                      <td className="py-3.5 px-4 font-mono font-bold text-[#00F5B8]">{item.reference_id}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#F0FDF9]">{item.participant_name}</div>
                        <div className="text-[11px] text-[#5A7E88]">{item.role}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[#9FB9C1]">
                        <div>{item.to_email}</div>
                        {item.error && (
                          <div className="text-[10px] text-red-400 mt-0.5 max-w-xs truncate" title={item.error}>
                            {item.error}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {item.status === 'sent' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Sent
                          </span>
                        ) : item.status === 'pending' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold">
                            <Clock className="w-3 h-3" /> Pending Send
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-red-300 text-[11px] font-semibold">
                            <XCircle className="w-3 h-3" /> Failed
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#9FB9C1]">{formatDateTime(item.sent_at)}</td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleResend(item)}
                          disabled={resendingId === item.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            item.status === 'pending'
                              ? 'bg-[#00F5B8] text-[#021713] hover:bg-[#5EE5BC]'
                              : 'bg-[#040E12] border border-[#00F5B8]/30 text-[#00F5B8] hover:bg-[#00F5B8]/15'
                          }`}
                        >
                          <Send className="w-3 h-3" />
                          <span>{resendingId === item.id ? 'Sending...' : item.status === 'pending' ? 'Send Mail' : 'Resend'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
