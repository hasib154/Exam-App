import { useEffect, useState } from 'react';
import { X, Share2, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import type { Subject, Chapter, UILanguage, MaterialSourceType } from '../types';
import { COMMON_CHAPTER_ID, createMaterial } from '../lib/firebase';
import { formatFileSize } from '../lib/i18n';

const SHARE_CACHE_NAME = 'prostuti-share-inbox-v1';

interface SharedFilePayload {
  file: File;
  name: string;
  type: string;
  size: number;
}

interface PendingShareData {
  title: string;
  text: string;
  url: string;
  files: SharedFilePayload[];
}

interface Props {
  lang: UILanguage;
  ownerId: string;
  subjects: Subject[];
  chapters: Chapter[];
  onImported: (subjectId: string) => void;
}

export function SharedImportModal({
  lang,
  ownerId,
  subjects,
  chapters,
  onImported,
}: Props) {
  const [pending, setPending] = useState<PendingShareData | null>(null);
  const [targetSubjectId, setTargetSubjectId] = useState<string>('');
  const [targetChapterId, setTargetChapterId] = useState<string>(COMMON_CHAPTER_ID);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const inspectShareCache = async () => {
      if (typeof caches === 'undefined') return;
      try {
        const cache = await caches.open(SHARE_CACHE_NAME);
        const metaResp = await cache.match('/__shared_meta.json');
        if (!metaResp) return;

        const meta = (await metaResp.json()) as {
          title?: string;
          text?: string;
          url?: string;
          files?: Array<{ cachePath: string; name: string; type: string; size: number }>;
        };

        const loadedFiles: SharedFilePayload[] = [];
        for (const f of meta.files || []) {
          const fileResp = await cache.match(f.cachePath);
          if (!fileResp) continue;
          const blob = await fileResp.blob();
          const reconstructed = new File([blob], f.name, {
            type: f.type || blob.type || 'application/octet-stream',
          });
          loadedFiles.push({
            file: reconstructed,
            name: f.name,
            type: reconstructed.type,
            size: reconstructed.size,
          });
        }

        if (
          active &&
          (loadedFiles.length > 0 || (meta.text && meta.text.trim()) || (meta.title && meta.title.trim()))
        ) {
          setPending({
            title: meta.title || '',
            text: meta.text || '',
            url: meta.url || '',
            files: loadedFiles,
          });
        }

        // Clean up query parameter if present
        if (window.location.search.includes('shared_import=1')) {
          const url = new URL(window.location.href);
          url.searchParams.delete('shared_import');
          window.history.replaceState({}, '', url.pathname + url.search);
        }
      } catch {
        // Ignore cache read issues in restricted contexts
      }
    };

    void inspectShareCache();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (subjects.length > 0 && !targetSubjectId) {
      setTargetSubjectId(subjects[0].id);
    }
  }, [subjects, targetSubjectId]);

  const clearShareCache = async () => {
    if (typeof caches !== 'undefined') {
      try {
        await caches.delete(SHARE_CACHE_NAME);
      } catch {
        // ignore
      }
    }
    setPending(null);
    setError(null);
    setDoneMessage(null);
  };

  if (!pending) return null;

  const subject = subjects.find((s) => s.id === targetSubjectId) || subjects[0] || null;
  const subChapters = subject ? chapters.filter((c) => c.subjectId === subject.id) : [];

  const handleImportNow = async () => {
    if (!subject) {
      setError(
        lang === 'bn'
          ? 'প্রথমে অন্তত একটি বিষয় তৈরি করুন।'
          : 'Please create at least one subject first.',
      );
      return;
    }

    const chosenChapter =
      targetChapterId === COMMON_CHAPTER_ID
        ? null
        : subChapters.find((c) => c.id === targetChapterId) || null;
    const isCommon = !chosenChapter;

    setImporting(true);
    setError(null);

    try {
      let savedCount = 0;

      for (const item of pending.files) {
        const lower = item.name.toLowerCase();
        const mimeType =
          item.type ||
          (lower.endsWith('.pdf')
            ? 'application/pdf'
            : lower.endsWith('.docx')
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : lower.endsWith('.sdocx')
                ? 'application/x-sdocx'
                : lower.endsWith('.md')
                  ? 'text/markdown'
                  : 'text/plain');

        const sourceType: MaterialSourceType =
          mimeType === 'application/pdf'
            ? 'pdf'
            : mimeType.startsWith('image/')
              ? 'image'
              : 'text';

        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result || '');
            resolve(str.includes(',') ? str.split(',')[1] : str);
          };
          reader.onerror = () => reject(new Error('Failed to read shared file.'));
          reader.readAsDataURL(item.file);
        });

        const resp = await fetch('/api/extract-material', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: item.name,
            mimeType,
            base64Data,
            subjectName: subject.name,
            chapterName: chosenChapter ? chosenChapter.name : 'General / Common Subject Source',
            chapterCode: chosenChapter ? chosenChapter.code : 'COMMON',
          }),
        });

        const data = (await resp.json()) as {
          title?: string;
          summary?: string;
          extractedText?: string;
          error?: string;
        };

        if (!resp.ok || !data.extractedText) {
          throw new Error(data.error || `Could not extract ${item.name}`);
        }

        await createMaterial(
          ownerId,
          subject.id,
          chosenChapter ? chosenChapter.id : COMMON_CHAPTER_ID,
          {
            title: data.title || item.name,
            sourceType,
            fileName: item.name,
            fileSizeBytes: item.size,
            summary: data.summary || '',
            extractedText: data.extractedText,
            scope: isCommon ? 'common' : 'chapter',
          },
        );
        savedCount++;
      }

      if (pending.files.length === 0 && (pending.text.trim() || pending.url.trim())) {
        const combinedText = [pending.text.trim(), pending.url.trim()]
          .filter(Boolean)
          .join('\n\n');
        const noteTitle =
          pending.title.trim() ||
          (lang === 'bn' ? 'Samsung Notes থেকে শেয়ার করা নোট' : 'Shared External Note');

        const resp = await fetch('/api/extract-material', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: noteTitle,
            mimeType: 'text/plain',
            rawText: combinedText,
            subjectName: subject.name,
            chapterName: chosenChapter ? chosenChapter.name : 'General / Common Subject Source',
            chapterCode: chosenChapter ? chosenChapter.code : 'COMMON',
          }),
        });
        const data = (await resp.json()) as {
          summary?: string;
          extractedText?: string;
        };
        const extracted = data.extractedText || combinedText;

        await createMaterial(
          ownerId,
          subject.id,
          chosenChapter ? chosenChapter.id : COMMON_CHAPTER_ID,
          {
            title: noteTitle,
            sourceType: 'note',
            fileName: '',
            fileSizeBytes: new Blob([extracted]).size,
            summary: data.summary || extracted.slice(0, 260),
            extractedText: extracted,
            scope: isCommon ? 'common' : 'chapter',
          },
        );
        savedCount++;
      }

      setDoneMessage(
        lang === 'bn'
          ? `${savedCount}টি শেয়ারকৃত ডকুমেন্ট সফলভাবে সংরক্ষিত হয়েছে!`
          : `Successfully imported ${savedCount} shared document(s)!`,
      );
      setTimeout(() => {
        void clearShareCache();
        onImported(subject.id);
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-bold text-slate-900">
              {lang === 'bn'
                ? 'Samsung Notes / এক্সটার্নাল অ্যাপ থেকে প্রাপ্ত ডকুমেন্ট'
                : 'Incoming Document from Samsung Notes / External App'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void clearShareCache()}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {doneMessage && (
            <div className="px-3.5 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{doneMessage}</span>
            </div>
          )}

          {/* Shared Payload Preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
            {pending.files.length > 0 ? (
              pending.files.map((f, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="font-semibold text-slate-900 truncate">{f.name}</span>
                  </div>
                  <span className="font-mono text-slate-500 shrink-0">
                    {formatFileSize(f.size)}
                  </span>
                </div>
              ))
            ) : (
              <div className="space-y-1">
                {pending.title && (
                  <p className="text-xs font-bold text-slate-900">{pending.title}</p>
                )}
                <p className="text-xs text-slate-600 line-clamp-4 whitespace-pre-wrap">
                  {pending.text || pending.url}
                </p>
              </div>
            )}
          </div>

          {subjects.length === 0 ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              {lang === 'bn'
                ? 'এই ফাইলটি সংরক্ষণ করার আগে অনুগ্রহ করে "বিষয় ও চ্যাপ্টার" ট্যাবে অন্তত একটি বিষয় তৈরি করুন।'
                : 'Please create at least one subject first before saving this shared file.'}
            </p>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'বিষয় নির্বাচন করুন' : 'Destination Subject'}
                </label>
                <select
                  value={subject?.id || ''}
                  onChange={(e) => {
                    setTargetSubjectId(e.target.value);
                    setTargetChapterId(COMMON_CHAPTER_ID);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'চ্যাপ্টার বা সাধারণ/কমন সোর্স' : 'Target Chapter or Common Source'}
                </label>
                <select
                  value={targetChapterId}
                  onChange={(e) => setTargetChapterId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={COMMON_CHAPTER_ID}>
                    {lang === 'bn'
                      ? 'সাধারণ / কমন সোর্স (সম্পূর্ণ বিষয়ের জন্য)'
                      : 'General / Common Subject Source (All Chapters)'}
                  </option>
                  {subChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.code} — {ch.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => void clearShareCache()}
              disabled={importing}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {lang === 'bn' ? 'বাতিল' : 'Dismiss'}
            </button>
            <button
              type="button"
              disabled={importing || subjects.length === 0}
              onClick={() => void handleImportNow()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {importing
                  ? lang === 'bn'
                    ? 'বিশ্লেষণ ও সংরক্ষণ হচ্ছে...'
                    : 'Extracting & Saving...'
                  : lang === 'bn'
                    ? 'সোর্স হিসেবে ইম্পোর্ট করুন'
                    : 'Import as Source'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
