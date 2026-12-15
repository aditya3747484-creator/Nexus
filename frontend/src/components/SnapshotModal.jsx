import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, Send, X } from 'lucide-react';

export default function SnapshotModal({ onSendSnapshot, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('user');
  const [retryKey, setRetryKey] = useState(0);
  const [captured, setCaptured] = useState(null); // { dataUrl, base64, mimeType, sizeBytes }
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const [flash, setFlash] = useState(false);
  const [sending, setSending] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      stopStream();
      setError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera is not supported on this device.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.name === 'NotAllowedError'
              ? 'Camera permission is required. Allow camera access when prompted or in your device/browser settings, then tap Retry.'
              : err.message || 'Could not access camera.'
          );
        }
      }
    }

    if (!captured) {
      startCamera();
    }

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, captured, retryKey]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (facingMode === 'user') {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.split(',')[1];
    const sizeBytes = Math.ceil((base64.length * 3) / 4);

    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    stopStream();
    setCaptured({ dataUrl, base64, mimeType: 'image/jpeg', sizeBytes });
  };

  const handleSend = async () => {
    if (!captured || sending) return;
    setSending(true);
    try {
      await onSendSnapshot(
        {
          id: `snap-${Date.now()}`,
          attachmentType: 'image',
          mimeType: captured.mimeType,
          fileName: `snapshot-${Date.now()}.jpg`,
          sizeBytes: captured.sizeBytes,
          dataBase64: captured.base64,
          previewUrl: captured.dataUrl
        },
        caption.trim()
      );
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to send snapshot.');
      setSending(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 text-white overflow-hidden shadow-2xl animate-modal-in"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800/80">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-semibold">Instant Snapshot</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            aria-label="Close camera"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-[3/4] max-h-[60vh] w-full bg-black flex items-center justify-center overflow-hidden">
          {error ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-rose-400 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => setRetryKey((k) => k + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Camera
              </button>
            </div>
          ) : captured ? (
            <img
              src={captured.dataUrl}
              alt="Captured snapshot"
              className="w-full h-full object-cover"
            />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
          )}

          {flash && <div className="absolute inset-0 bg-white/80 pointer-events-none" />}
        </div>

        <div className="p-4 space-y-3 bg-zinc-950">
          {captured ? (
            <>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a quick caption..."
                maxLength={500}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-indigo-500"
              />
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setCaptured(null)}
                  disabled={sending}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm font-medium hover:bg-zinc-800 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={sending}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:opacity-95 disabled:opacity-50 transition-opacity"
                >
                  <Send className="h-4 w-4" />
                  {sending ? 'Sending...' : 'Send Snapshot'}
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between px-4">
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
                }
                className="p-3 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                title="Switch camera"
              >
                <RefreshCw className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={handleCapture}
                disabled={Boolean(error)}
                className="h-16 w-16 rounded-full border-4 border-white/80 bg-white/20 hover:bg-white/30 active:scale-95 transition-all flex items-center justify-center disabled:opacity-40"
                title="Take snapshot"
              >
                <span className="h-12 w-12 rounded-full bg-white block" />
              </button>

              <div className="w-11" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
