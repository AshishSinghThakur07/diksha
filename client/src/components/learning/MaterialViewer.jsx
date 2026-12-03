// client/src/components/learning/MaterialViewer.jsx
// Reusable secure MaterialViewer supporting PDFs (page/zoom/fullscreen), images (zoom/fullscreen),
// allowlisted video embeds, offline cached blobs, download fallback, and expired URL retry (Module 23).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileWarning,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '../ui';
import { fetchFilePreviewSource } from '../../services/fileService';
import { getStudyMaterialResourceAccess, describeError } from '../../services/studyMaterialService';
import { isSafeHttpUrl } from '../../utils/studyMaterialPresentation';
import { resolveSafeEmbedUrl, resolveViewerKind } from '../../utils/materialViewerHelpers';

export const MaterialViewer = ({
  material,
  offlineBlobUrl = null,
  isOfflineMode = false,
  onDownload,
}) => {
  const containerRef = useRef(null);
  const [sourceUrl, setSourceUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [pdfPage, setPdfPage] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const kind = resolveViewerKind(material);

  const loadSource = useCallback(async () => {
    if (!material) return;

    if (offlineBlobUrl) {
      setSourceUrl(offlineBlobUrl);
      setError(null);
      setLoading(false);
      return undefined;
    }

    if (kind === 'external_link' || kind === 'video_embed') {
      const safe = isSafeHttpUrl(material.externalUrl);
      setSourceUrl(safe ? material.externalUrl : null);
      setError(safe ? null : 'This external link failed safety validation.');
      return undefined;
    }

    if (kind === 'download_only') {
      setSourceUrl(null);
      setError(null);
      return undefined;
    }

    if (isOfflineMode) {
      setSourceUrl(null);
      setError('You are offline and this material has not been saved for offline viewing.');
      return undefined;
    }

    let cancelled = false;
    let revokeFn = null;
    setLoading(true);
    setError(null);

    try {
      // First verify StudyMaterial authorization via Module 22 /access endpoint
      const access = await getStudyMaterialResourceAccess(material._id);
      if (cancelled) return undefined;

      if (access.fileAccess?.provider === 'cloudinary' && access.fileAccess?.url) {
        setSourceUrl(access.fileAccess.url);
      } else if (material.file?.id) {
        const preview = await fetchFilePreviewSource(material.file.id);
        if (cancelled) {
          preview.revoke?.();
          return undefined;
        }
        revokeFn = preview.revoke || null;
        setSourceUrl(preview.url);
      } else {
        setError('Attached file reference is unavailable.');
      }
    } catch (err) {
      if (!cancelled) {
        setError(describeError(err).message);
      }
    } finally {
      if (!cancelled) setLoading(false);
    }

    return () => {
      cancelled = true;
      revokeFn?.();
    };
  }, [material, offlineBlobUrl, kind, isOfflineMode]);

  useEffect(() => {
    let cleanup;
    let active = true;
    loadSource().then((fn) => {
      if (!active) {
        fn?.();
      } else {
        cleanup = fn;
      }
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [loadSource]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser sandbox; fail cleanly
    }
  };

  if (!material) return null;

  const pdfDisplayUrl =
    kind === 'pdf' && sourceUrl
      ? `${sourceUrl.split('#')[0]}#page=${Math.max(1, pdfPage)}&zoom=${zoom}`
      : sourceUrl;

  const embedUrl = kind === 'video_embed' ? resolveSafeEmbedUrl(material.externalUrl) : null;

  return (
    <div
      ref={containerRef}
      className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col"
    >
      {/* Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">{material.file?.originalName || material.title}</span>
          {offlineBlobUrl && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              Viewing Offline Copy
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(kind === 'image' || kind === 'pdf') && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                aria-label="Zoom out"
                title="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center text-xs font-medium text-slate-700">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(250, z + 25))}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                aria-label="Zoom in"
                title="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {kind === 'pdf' && (
            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Prev Pg
              </button>
              <span className="text-xs font-medium text-slate-700 px-1">Pg {pdfPage}</span>
              <button
                type="button"
                onClick={() => setPdfPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Next Pg
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={loadSource}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="Refresh viewer"
            title="Refresh access"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          {onDownload && !isOfflineMode && (
            <Button type="button" size="sm" variant="secondary" onClick={onDownload}>
              <Download className="h-3.5 w-3.5 mr-1" />
              Download
            </Button>
          )}
        </div>
      </div>

      {/* Viewer Surface */}
      <div className="min-h-[380px] bg-slate-100 flex items-center justify-center p-4">
        {loading && (
          <div className="flex flex-col items-center gap-2 text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
            <p className="text-sm">Loading authorized resource…</p>
          </div>
        )}

        {!loading && error && (
          <div className="max-w-md text-center space-y-3 rounded-xl border border-rose-200 bg-white p-6">
            <FileWarning className="h-8 w-8 text-rose-500 mx-auto" />
            <p className="text-sm font-medium text-slate-800">{error}</p>
            <div className="flex justify-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={loadSource}>
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Retry
              </Button>
              {onDownload && !isOfflineMode && (
                <Button type="button" size="sm" variant="secondary" onClick={onDownload}>
                  Download Instead
                </Button>
              )}
            </div>
          </div>
        )}

        {!loading && !error && kind === 'pdf' && pdfDisplayUrl && (
          <iframe
            key={pdfDisplayUrl}
            src={pdfDisplayUrl}
            title={material.title}
            className="w-full h-[72vh] rounded-lg border border-slate-200 bg-white"
          />
        )}

        {!loading && !error && kind === 'image' && sourceUrl && (
          <div className="overflow-auto max-h-[72vh] flex items-center justify-center w-full">
            <img
              src={sourceUrl}
              alt={material.title}
              style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'center center' }}
              className="max-h-[68vh] max-w-full rounded-lg shadow-sm transition-transform"
            />
          </div>
        )}

        {!loading && !error && kind === 'video_file' && sourceUrl && (
          <video src={sourceUrl} controls className="w-full max-h-[70vh] rounded-lg bg-black" />
        )}

        {!loading && !error && kind === 'audio_file' && sourceUrl && (
          <audio src={sourceUrl} controls className="w-full max-w-lg" />
        )}

        {!loading && !error && kind === 'video_embed' && embedUrl && (
          <iframe
            src={embedUrl}
            title={material.title}
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full aspect-video max-h-[70vh] rounded-lg border border-slate-200 bg-black"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        )}

        {!loading && !error && kind === 'external_link' && sourceUrl && (
          <div className="max-w-md text-center space-y-3 rounded-xl border border-slate-200 bg-white p-6">
            <ExternalLink className="h-8 w-8 text-primary-600 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">External Learning Resource</h3>
            <p className="text-xs text-slate-600 break-all">{sourceUrl}</p>
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
            >
              <ExternalLink className="h-4 w-4" />
              Open in New Tab
            </a>
          </div>
        )}

        {!loading && !error && kind === 'download_only' && (
          <div className="max-w-md text-center space-y-3 rounded-xl border border-slate-200 bg-white p-6">
            <Download className="h-8 w-8 text-primary-600 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">Downloadable Document</h3>
            <p className="text-xs text-slate-600">
              Inline browser preview is not supported for this document format ({material.file?.mimeType || 'document'}). Download to view it in your native application.
            </p>
            {onDownload && !isOfflineMode && (
              <Button type="button" variant="primary" onClick={onDownload}>
                <Download className="h-4 w-4 mr-1.5" />
                Download {material.file?.originalName || 'Document'}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MaterialViewer;
