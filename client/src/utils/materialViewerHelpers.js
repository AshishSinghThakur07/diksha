// client/src/utils/materialViewerHelpers.js
// Safe media/embed detection and viewer mode resolution for MaterialViewer (Module 23).

import { isSafeHttpUrl } from './studyMaterialPresentation.js';

/**
 * Safely extract a YouTube embed URL from standard youtube.com / youtu.be links.
 * Returns null for any untrusted or non-YouTube URL.
 */
export const resolveSafeEmbedUrl = (rawUrl) => {
  if (!isSafeHttpUrl(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }

    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const id = parsed.searchParams.get('v') || '';
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
      }
      if (parsed.pathname.startsWith('/embed/')) {
        const id = parsed.pathname.split('/')[2] || '';
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
      }
    }

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const id = segments[segments.length - 1] || '';
      return /^\d{4,15}$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }

    return null;
  } catch {
    return null;
  }
};

export const resolveViewerKind = (material) => {
  if (!material) return 'unsupported';
  if (material.materialType === 'video_link') {
    return resolveSafeEmbedUrl(material.externalUrl) ? 'video_embed' : 'external_link';
  }
  if (material.materialType === 'external_link') {
    return 'external_link';
  }
  const mime = String(material.file?.mimeType || '').toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video_file';
  if (mime.startsWith('audio/')) return 'audio_file';
  return 'download_only';
};
