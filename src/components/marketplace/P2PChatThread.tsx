import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CornerUpLeft,
  Flag,
  ImagePlus,
  Lock,
  Mic,
  Pause,
  Play,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { encryptChatPayload, validateChatImageSize } from '../../lib/e2ee';
import { formatUzDateTime } from '../../lib/marketplace-logic';
import {
  marketplaceFetch,
  marketplaceUploadJsonWithProgress,
} from '../../lib/marketplace-session';
import type { ListingMessage } from '../../types/stockflow';

interface P2PChatThreadProps {
  listingId: number;
  threadId?: number | null;
  buyerKey: string;
  buyerName: string;
  sellerName: string;
  perspective: 'buyer' | 'seller';
  messages: ListingMessage[];
  loading?: boolean;
  showQuickStarters?: boolean;
  timelineClassName?: string;
  onRefresh: () => Promise<void>;
}

const QUICK_STARTERS = [
  'Assalomu alaykum, qurilma hali sotilmadimi?',
  'Batareyasi qancha vaqt ushlaydi?',
  'IMEI hujjati va qutisi bormi?',
  'Narxini biroz tushira olasizmi?',
];

const REPORT_REASONS = [
  'Firibgarlik shubhasi',
  'Soxta IMEI yoki noto‘g‘ri ma’lumot',
  'Haqorat yoki spam xabarlar',
  'Taqiqlangan mahsulot',
];

const AUDIO_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return AUDIO_MIME_CANDIDATES.find((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+);/i);
    const mime = mimeMatch ? mimeMatch[1] : 'audio/webm';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

const VoiceMessagePlayer: React.FC<{ src: string; isBuyerMsg: boolean }> = ({ src, isBuyerMsg }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string>(src);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playError, setPlayError] = useState(false);

  useEffect(() => {
    let createdUrl: string | null = null;
    if (src.startsWith('data:')) {
      const blob = dataUrlToBlob(src);
      if (blob && blob.size > 0) {
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      } else {
        setObjectUrl(src);
      }
    } else {
      setObjectUrl(src);
    }
    return () => {
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    setPlayError(false);
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlayError(true);
      }
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`my-1 flex items-center gap-2.5 rounded-lg px-2.5 py-2 min-w-[200px] ${
        isBuyerMsg ? 'bg-sky-700/70 text-white' : 'bg-slate-100 text-slate-800'
      }`}
    >
      <audio
        ref={audioRef}
        src={objectUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setPlaying(false);
          setPlayError(true);
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Ovozli xabarni pauza qilish' : 'Ovozli xabarni tinglash'}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
          isBuyerMsg
            ? 'bg-white text-sky-700 hover:bg-sky-50'
            : 'bg-slate-900 text-white hover:bg-slate-800'
        }`}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          className={`h-1.5 w-full overflow-hidden rounded-full ${
            isBuyerMsg ? 'bg-sky-900/50' : 'bg-slate-300'
          }`}
        >
          <div
            className={`h-full transition-all ${isBuyerMsg ? 'bg-white' : 'bg-sky-600'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums opacity-85">
          <span>{playError ? 'Ijro xatosi' : 'Ovozli xabar'}</span>
          <span>
            {formatDurationClock(currentTime)} / {formatDurationClock(duration)}
          </span>
        </div>
      </div>
    </div>
  );
};

async function readImagePayload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      // Keep large photos lossless/fast without crashing canvas; gently downscale only medium images
      if (file.size <= 450 * 1024 || file.size > 4 * 1024 * 1024) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const P2PChatThread: React.FC<P2PChatThreadProps> = ({
  listingId,
  threadId = null,
  buyerKey,
  buyerName,
  sellerName,
  perspective,
  messages,
  loading = false,
  showQuickStarters = true,
  timelineClassName = 'flex-1 min-h-[440px] lg:h-[calc(100vh-240px)]',
  onRefresh,
}) => {
  const [chatText, setChatText] = useState('');
  const [replyTo, setReplyTo] = useState<ListingMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [statusNote, setStatusNote] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const recordingSecRef = useRef(0);
  const timelineEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingRef.current = true;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const postMessage = async (
    payload: {
      body: string;
      messageType?: 'text' | 'image' | 'voice';
      attachmentUrl?: string | null;
      attachmentName?: string | null;
      attachmentSize?: number | null;
    },
    trackUpload = false,
  ) => {
    setStatusNote(null);
    setBusy(true);
    if (trackUpload) setUploadProgress(5);
    try {
      const cipherText = await encryptChatPayload(payload.body, listingId, buyerKey);
      const bodyPayload = {
        body: payload.body,
        senderRole: perspective,
        buyerKey,
        buyerName,
        senderName: perspective === 'seller' ? sellerName : buyerName,
        messageType: payload.messageType ?? 'text',
        attachmentUrl: payload.attachmentUrl ?? null,
        attachmentName: payload.attachmentName ?? null,
        attachmentSize: payload.attachmentSize ?? null,
        replyToId: replyTo?.id ?? null,
        replyPreview: replyTo ? replyTo.body.slice(0, 90) : null,
        isEncrypted: true,
        cipherText,
      };

      if (trackUpload) {
        await marketplaceUploadJsonWithProgress(
          `/api/v1/marketplace/listings/${listingId}/messages`,
          bodyPayload,
          (pct) => setUploadProgress(pct),
        );
      } else {
        const res = await marketplaceFetch(`/api/v1/marketplace/listings/${listingId}/messages`, {
          method: 'POST',
          body: JSON.stringify(bodyPayload),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'Xabar yuborilmadi.');
      }

      setReplyTo(null);
      await onRefresh();
    } catch (err) {
      setStatusNote({
        type: 'error',
        text: err instanceof Error ? err.message : 'Xabar yuborishda xatolik yuz berdi.',
      });
    } finally {
      setUploadProgress(null);
      setBusy(false);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusNote(null);
    try {
      validateChatImageSize(file.size);
      const dataUrl = await readImagePayload(file);
      await postMessage(
        {
          body: chatText.trim() || `Rasm: ${file.name}`,
          messageType: 'image',
          attachmentUrl: dataUrl,
          attachmentName: file.name,
          attachmentSize: file.size,
        },
        true,
      );
      setChatText('');
    } catch (err) {
      setStatusNote({
        type: 'error',
        text: err instanceof Error ? err.message : 'Rasmni yuklab bo‘lmadi.',
      });
    }
  };

  const stopTracksAndTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startVoiceRecording = async () => {
    setStatusNote(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setStatusNote({
        type: 'error',
        text: 'Brauzerda ovozli xabar yozib olish qo‘llab-quvvatlanmaydi.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopTracksAndTimer();
        setRecording(false);
        const wasCancelled = cancelRecordingRef.current;
        cancelRecordingRef.current = false;
        if (wasCancelled) {
          chunksRef.current = [];
          return;
        }

        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];

        if (blob.size <= 0) {
          setStatusNote({
            type: 'error',
            text: 'Ovozli xabar bo‘sh yozib olindi. Mikrofon ulanganligini tekshiring.',
          });
          return;
        }

        const reader = new FileReader();
        reader.onerror = () => {
          setStatusNote({
            type: 'error',
            text: 'Ovozli xabarni tayyorlashda xatolik yuz berdi.',
          });
        };
        reader.onload = async () => {
          const ext = resolvedMime.includes('mp4')
            ? 'm4a'
            : resolvedMime.includes('ogg')
              ? 'ogg'
              : 'webm';
          await postMessage({
            body: `Ovozli xabar (${formatDurationClock(recordingSecRef.current)})`,
            messageType: 'voice',
            attachmentUrl: String(reader.result || ''),
            attachmentName: `ovozli-xabar.${ext}`,
            attachmentSize: blob.size,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recordingSecRef.current = 0;
      setRecordingSec(0);
      setRecording(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
      }, 1000);
    } catch (err) {
      stopTracksAndTimer();
      setRecording(false);
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatusNote({
          type: 'error',
          text: 'Mikrofonga ruxsat berilmadi. Ovozli xabar uchun brauzer sozlamasidan mikrofon ruxsatini yoqing.',
        });
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setStatusNote({
          type: 'error',
          text: 'Mikrofon qurilmasi topilmadi.',
        });
      } else {
        setStatusNote({
          type: 'error',
          text: 'Mikrofonni ishga tushirib bo‘lmadi.',
        });
      }
    }
  };

  const finishVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopTracksAndTimer();
      setRecording(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNote(null);
    setBusy(true);
    try {
      const res = await marketplaceFetch(`/api/v1/marketplace/listings/${listingId}/report`, {
        method: 'POST',
        body: JSON.stringify({
          threadId,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Shikoyat yuborilmadi.');
      setReportOpen(false);
      setReportDetails('');
      setStatusNote({
        type: 'success',
        text: 'Shikoyatingiz moderatsiya jamoasiga yuborildi. Rahmat!',
      });
    } catch (err) {
      setStatusNote({
        type: 'error',
        text: err instanceof Error ? err.message : 'Shikoyat yuborishda xatolik.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-2.5">
      {/* Subtle Header Actions (No bulky green banner, no hex key fingerprint) */}
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3 w-3 text-slate-400" />
          <span>Himoyalangan suhbat</span>
        </span>

        <button
          type="button"
          onClick={() => setReportOpen((v) => !v)}
          className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-red-700 transition-colors"
        >
          <Flag className="h-3 w-3" />
          Suhbatga shikoyat qilish
        </button>
      </div>

      {/* Inline Report Form */}
      {reportOpen && (
        <form
          onSubmit={handleReportSubmit}
          className="rounded-md border border-red-200 bg-red-50/60 p-3 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-red-900">Suhbat yoki e’lon bo‘yicha shikoyat</span>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              aria-label="Shikoyat oynasini yopish"
              className="text-red-700 hover:text-red-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <select
            aria-label="Shikoyat sababi"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Qo‘shimcha tafsilotlar (ixtiyoriy)..."
            aria-label="Shikoyat tafsilotlari"
            className="w-full rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
            >
              Yuborish
            </button>
          </div>
        </form>
      )}

      {statusNote && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-xs font-medium ${
            statusNote.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {statusNote.text}
        </div>
      )}

      {/* Quick Uzbek Starter Chips */}
      {showQuickStarters && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK_STARTERS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={busy}
              onClick={() => postMessage({ body: q })}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-200 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Tall Messages Timeline */}
      <div
        className={`${timelineClassName} overflow-y-auto space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5`}
      >
        {loading && messages.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">Xabarlar yuklanmoqda...</div>
        ) : messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Hozircha xabarlar yo‘q. Savolingizni yozing, rasm yoki ovozli xabar yuboring.
          </div>
        ) : (
          messages.map((m) => {
            if (m.senderRole === 'system') {
              return (
                <div
                  key={m.id}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-center text-[11px] text-slate-600"
                >
                  {m.body}
                </div>
              );
            }
            const isBuyerMsg = m.senderRole === 'buyer';
            return (
              <div
                key={m.id}
                className={`group flex flex-col ${isBuyerMsg ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs shadow-2xs ${
                    isBuyerMsg
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span
                      className={`text-[10px] font-semibold ${
                        isBuyerMsg ? 'text-sky-100' : 'text-slate-500'
                      }`}
                    >
                      {m.senderName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(m)}
                      title="Javob berish"
                      aria-label={`"${m.body.slice(0, 20)}" xabariga javob berish`}
                      className={`inline-flex items-center gap-0.5 text-[10px] opacity-85 hover:opacity-100 ${
                        isBuyerMsg ? 'text-sky-100' : 'text-slate-500'
                      }`}
                    >
                      <CornerUpLeft className="h-2.5 w-2.5" />
                      Javob berish
                    </button>
                  </div>

                  {m.replyPreview && (
                    <div
                      className={`mb-1.5 rounded px-2 py-1 text-[10px] border-l-2 ${
                        isBuyerMsg
                          ? 'bg-sky-700/60 border-sky-200 text-sky-100'
                          : 'bg-slate-100 border-slate-400 text-slate-600'
                      }`}
                    >
                      Javob: {m.replyPreview}
                    </div>
                  )}

                  {m.messageType === 'image' && m.attachmentUrl && (
                    <div className="mb-1.5 overflow-hidden rounded-md border border-black/10">
                      <img
                        src={m.attachmentUrl}
                        alt={m.attachmentName || 'Chat rasmi'}
                        referrerPolicy="no-referrer"
                        className="max-h-60 w-full object-cover bg-slate-100"
                      />
                    </div>
                  )}

                  {m.messageType === 'voice' && m.attachmentUrl && (
                    <VoiceMessagePlayer src={m.attachmentUrl} isBuyerMsg={isBuyerMsg} />
                  )}

                  <p className="leading-relaxed break-words">{m.body}</p>
                </div>

                {m.isSuspicious && m.warningNote && (
                  <div className="mt-1 flex max-w-[85%] items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                    <span>{m.warningNote}</span>
                  </div>
                )}

                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                  <span>{formatUzDateTime(m.createdAt, true)}</span>
                </div>
              </div>
            );
          })
        )}
        <div ref={timelineEndRef} />
      </div>

      {/* Upload Progress Indicator for large files */}
      {uploadProgress !== null && (
        <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 space-y-1">
          <div className="flex items-center justify-between font-medium">
            <span>Rasm yuklanmoqda...</span>
            <span className="font-mono tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-200">
            <div
              className="h-full bg-sky-600 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Reply Draft Preview */}
      {replyTo && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
          <div className="truncate">
            <span className="font-semibold">Javob berilmoqda ({replyTo.senderName}): </span>
            <span className="text-sky-700">{replyTo.body}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            aria-label="Javobni bekor qilish"
            className="text-sky-700 hover:text-sky-950"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer Bar: Recording State OR Text + Image (100 MB max) + Voice */}
      {recording ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
            <span>Ovozli xabar yozilmoqda</span>
            <span className="font-mono tabular-nums">{formatDurationClock(recordingSec)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cancelVoiceRecording}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={finishVoiceRecording}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Send className="h-3.5 w-3.5" />
              Yuborish
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (chatText.trim()) {
              const val = chatText.trim();
              setChatText('');
              postMessage({ body: val });
            }
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            onChange={handleImagePick}
            className="hidden"
            aria-label="Rasm tanlash (maksimal 100 MB)"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => imageInputRef.current?.click()}
            title="Rasm yuborish (maksimal 100 MB)"
            aria-label="Rasm yuborish (maksimal 100 MB)"
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
          >
            <ImagePlus className="h-4 w-4 text-sky-600" />
            <span className="hidden sm:inline">Rasm yuborish</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={startVoiceRecording}
            title="Ovozli xabar yozish"
            aria-label="Ovozli xabar yozish"
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
          >
            <Mic className="h-4 w-4 text-slate-600" />
            <span className="hidden sm:inline">Ovozli xabar</span>
          </button>

          <input
            type="text"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            placeholder={
              perspective === 'seller'
                ? 'Sotuvchi nomidan javob yozing...'
                : 'Sotuvchiga xabar yozing...'
            }
            aria-label="Xabar matni"
            className="h-10 min-w-[160px] flex-1 rounded-md border border-slate-200 px-3 text-xs focus:border-sky-600 focus:outline-none"
          />

          <button
            type="submit"
            disabled={busy || !chatText.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Yuborish
          </button>
        </form>
      )}

      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>Maksimal hajm: 100 MB · Ovozli xabar va javob berish faol</span>
      </div>
    </div>
  );
};
