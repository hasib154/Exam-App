import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Upload,
  FileText,
  Trash2,
  Edit3,
  Check,
  X,
  Loader2,
  Play,
  Eye,
  BookMarked,
  StickyNote,
  Palette,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Mic,
  Clock,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  ChevronRight,
  Share2,
  ClipboardPaste,
  Download,
  MessageSquare,
  Smartphone,
  BrainCircuit,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type {
  Subject,
  Chapter,
  Material,
  ExamAttempt,
  UILanguage,
  MaterialSourceType,
  SubjectColor,
  ExamType,
} from '../types';
import {
  COMMON_CHAPTER_ID,
  createSubject,
  updateSubject,
  updateSubjectColor,
  reorderSubjects,
  deleteSubjectCascade,
  createChapter,
  updateChapter,
  updateChapterColor,
  reorderChapters,
  deleteChapterCascade,
  createMaterial,
  deleteMaterial,
} from '../lib/firebase';
import {
  SUBJECT_COLORS,
  COLOR_THEMES,
  getColorTheme,
  formatSrsDueLabel,
} from '../lib/colors';
import { STARTER_SUBJECTS, formatFileSize } from '../lib/i18n';

interface Props {
  lang: UILanguage;
  ownerId: string;
  subjects: Subject[];
  chapters: Chapter[];
  materials: Material[];
  attempts: ExamAttempt[];
  resetSignal?: number;
  onStartExamForSubject: (subjectId: string, chapterId?: string, mode?: ExamType) => void;
  onStartGeminiLiveTest: (subjectId: string, chapterId?: string) => void;
  onAskAiChat: (subjectId: string, chapterId?: string, prompt?: string) => void;
}

export function SubjectsWorkspace({
  lang,
  ownerId,
  subjects,
  chapters,
  materials,
  attempts,
  resetSignal,
  onStartExamForSubject,
  onStartGeminiLiveTest,
  onAskAiChat,
}: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  // Dedicated 2-page navigation: null = Subjects Grid Page, string = Dedicated Subject Chapters Page
  const [openedSubjectId, setOpenedSubjectId] = useState<string | null>(null);
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null);
  const [gridCols, setGridCols] = useState<2 | 3 | 4>(3);

  // Subject create/edit state
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDesc, setSubDesc] = useState('');
  const [subColor, setSubColor] = useState<SubjectColor>('indigo');
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [colorPickerSubId, setColorPickerSubId] = useState<string | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [seedingStarters, setSeedingStarters] = useState(false);

  // Chapter create/edit & drag-and-drop state
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [chName, setChName] = useState('');
  const [chCode, setChCode] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chColor, setChColor] = useState<SubjectColor>('indigo');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [colorPickerChId, setColorPickerChId] = useState<string | null>(null);
  const [confirmDeleteChId, setConfirmDeleteChId] = useState<string | null>(null);
  const [draggedChapterId, setDraggedChapterId] = useState<string | null>(null);
  const [dragOverChapterId, setDragOverChapterId] = useState<string | null>(null);

  // Common (subject-wide) source panel state
  const [showCommonUpload, setShowCommonUpload] = useState(false);
  const [commonInputMode, setCommonInputMode] = useState<'file' | 'note' | 'apps'>('file');
  const [uploadingCommonFile, setUploadingCommonFile] = useState(false);
  const [commonNoteTitle, setCommonNoteTitle] = useState('');
  const [commonNoteContent, setCommonNoteContent] = useState('');
  const [savingCommonNote, setSavingCommonNote] = useState(false);

  // Chapter-level material upload / paste state
  const [materialInputMode, setMaterialInputMode] = useState<'file' | 'note' | 'apps'>('file');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [importingClipboard, setImportingClipboard] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [viewingMaterialId, setViewingMaterialId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const chapterFileInputRef = useRef<HTMLInputElement | null>(null);
  const commonFileInputRef = useRef<HTMLInputElement | null>(null);

  // Return to Subjects Grid when user clicks the top-level "Subjects" nav item
  useEffect(() => {
    if (resetSignal && resetSignal > 0) {
      setOpenedSubjectId(null);
      setExpandedChapterId(null);
      setShowAddChapter(false);
      setShowCommonUpload(false);
      setStatusError(null);
      setStatusNotice(null);
    }
  }, [resetSignal]);

  const activeSubjectIndex = openedSubjectId
    ? subjects.findIndex((s) => s.id === openedSubjectId)
    : -1;
  const activeSubject = activeSubjectIndex >= 0 ? subjects[activeSubjectIndex] : null;
  const activeSubjectId = activeSubject?.id || null;
  const activeSubjectTheme = activeSubject
    ? getColorTheme(activeSubject.color, activeSubjectIndex)
    : COLOR_THEMES.indigo;

  const subjectChapters = activeSubjectId
    ? chapters.filter((c) => c.subjectId === activeSubjectId)
    : [];

  const commonSubjectMaterials = activeSubjectId
    ? materials.filter(
        (m) =>
          m.subjectId === activeSubjectId &&
          (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
      )
    : [];

  const handleOpenSubject = (subjectId: string) => {
    setOpenedSubjectId(subjectId);
    setExpandedChapterId(null);
    setShowAddChapter(false);
    setEditingChapterId(null);
    setShowCommonUpload(false);
    setColorPickerSubId(null);
    setConfirmDeleteSubId(null);
    setStatusError(null);
    setStatusNotice(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleBackToSubjectsGrid = () => {
    setOpenedSubjectId(null);
    setExpandedChapterId(null);
    setShowAddChapter(false);
    setEditingChapterId(null);
    setShowCommonUpload(false);
    setStatusError(null);
    setStatusNotice(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSeedStarterSubjects = async () => {
    setSeedingStarters(true);
    setStatusError(null);
    try {
      for (let i = 0; i < STARTER_SUBJECTS.length; i++) {
        const template = STARTER_SUBJECTS[i];
        const localized = template[lang];
        const createdSubId = await createSubject(ownerId, {
          name: localized.name,
          code: localized.code,
          description: localized.description,
          color: template.color,
          sortOrder: subjects.length + i,
        });
        for (let chIdx = 0; chIdx < localized.chapters.length; chIdx++) {
          const ch = localized.chapters[chIdx];
          await createChapter(ownerId, createdSubId, {
            name: ch.name,
            code: ch.code,
            description: '',
            color: template.color,
            sortOrder: chIdx,
          });
        }
      }
      setStatusNotice(
        lang === 'bn'
          ? '৬টি রঙিন নমুনা বিষয় ও চ্যাপ্টার যোগ করা হয়েছে। যেকোনো বিষয় কার্ডে ক্লিক করলেই সরাসরি তার চ্যাপ্টার পেজ খুলে যাবে।'
          : 'Added 6 colorful starter subjects with chapters. Click any subject card to open its dedicated chapters page.',
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setSeedingStarters(false);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim() || !subCode.trim()) return;
    setBusy(true);
    setStatusError(null);
    try {
      if (editingSubjectId) {
        await updateSubject(editingSubjectId, {
          name: subName,
          code: subCode,
          description: subDesc,
          color: subColor,
        });
        setEditingSubjectId(null);
      } else {
        await createSubject(ownerId, {
          name: subName,
          code: subCode,
          description: subDesc,
          color: subColor,
          sortOrder: subjects.length,
        });
      }
      setSubName('');
      setSubCode('');
      setSubDesc('');
      setShowAddSubject(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMoveSubject = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= subjects.length) return;
    const reordered = [...subjects];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setBusy(true);
    try {
      await reorderSubjects(reordered.map((s) => s.id));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditSubject = (sub: Subject, idx: number) => {
    setEditingSubjectId(sub.id);
    setSubName(sub.name);
    setSubCode(sub.code);
    setSubDesc(sub.description || '');
    setSubColor(getColorTheme(sub.color, idx).key);
    setShowAddSubject(true);
  };

  const handleDeleteSubject = async (subId: string) => {
    setBusy(true);
    setStatusError(null);
    try {
      await deleteSubjectCascade(subId, chapters, materials);
      setConfirmDeleteSubId(null);
      if (openedSubjectId === subId) {
        setOpenedSubjectId(null);
        setExpandedChapterId(null);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectId || !chName.trim() || !chCode.trim()) return;
    setBusy(true);
    setStatusError(null);
    try {
      if (editingChapterId) {
        await updateChapter(editingChapterId, {
          name: chName,
          code: chCode,
          description: chDesc,
          color: chColor,
        });
        setEditingChapterId(null);
      } else {
        const newChId = await createChapter(ownerId, activeSubjectId, {
          name: chName,
          code: chCode,
          description: chDesc,
          color: chColor,
          sortOrder: subjectChapters.length,
        });
        setExpandedChapterId(newChId);
      }
      setChName('');
      setChCode('');
      setChDesc('');
      setShowAddChapter(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStartEditChapter = (ch: Chapter) => {
    setEditingChapterId(ch.id);
    setChName(ch.name);
    setChCode(ch.code);
    setChDesc(ch.description || '');
    setChColor(ch.color || activeSubjectTheme.key);
    setShowAddChapter(true);
  };

  const handleDeleteChapter = async (chId: string) => {
    setBusy(true);
    setStatusError(null);
    try {
      await deleteChapterCascade(chId, materials);
      setConfirmDeleteChId(null);
      if (expandedChapterId === chId) {
        setExpandedChapterId(null);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMoveChapter = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= subjectChapters.length) return;
    const reordered = [...subjectChapters];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setBusy(true);
    setStatusError(null);
    try {
      await reorderChapters(reordered.map((c) => c.id));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDropChapter = async (targetChapterId: string) => {
    if (!draggedChapterId || draggedChapterId === targetChapterId) {
      setDraggedChapterId(null);
      setDragOverChapterId(null);
      return;
    }
    const fromIdx = subjectChapters.findIndex((c) => c.id === draggedChapterId);
    const toIdx = subjectChapters.findIndex((c) => c.id === targetChapterId);
    setDraggedChapterId(null);
    setDragOverChapterId(null);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    const reordered = [...subjectChapters];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    setBusy(true);
    setStatusError(null);
    try {
      await reorderChapters(reordered.map((c) => c.id));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  // Shared file extraction & save helper for both Common Subject Sources and Chapter Sources
  const uploadSourceFile = async (file: File, targetChapter: Chapter | null) => {
    if (!activeSubject) return;
    if (file.size > 15 * 1024 * 1024) {
      setStatusError(
        lang === 'bn'
          ? 'ফাইলের আকার সর্বোচ্চ ১৫ মেগাবাইট হতে পারে।'
          : 'Maximum file size is 15 MB.',
      );
      return;
    }

    const lowerName = file.name.toLowerCase();
    const mimeType =
      file.type ||
      (lowerName.endsWith('.pdf')
        ? 'application/pdf'
        : lowerName.endsWith('.docx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : lowerName.endsWith('.sdocx')
            ? 'application/vnd.samsung.notes'
            : lowerName.endsWith('.html') || lowerName.endsWith('.htm')
              ? 'text/html'
              : lowerName.endsWith('.rtf')
                ? 'application/rtf'
                : lowerName.endsWith('.csv')
                  ? 'text/csv'
                  : lowerName.endsWith('.md')
                    ? 'text/markdown'
                    : 'text/plain');

    const sourceType: MaterialSourceType =
      mimeType === 'application/pdf'
        ? 'pdf'
        : mimeType.startsWith('image/')
          ? 'image'
          : lowerName.endsWith('.sdocx') || lowerName.endsWith('.docx')
            ? 'note'
            : 'text';

    const isCommon = targetChapter === null;
    if (isCommon) {
      setUploadingCommonFile(true);
    } else {
      setUploadingFile(true);
    }
    setStatusError(null);
    setStatusNotice(null);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          resolve(base64);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/extract-material', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType,
          base64Data,
          subjectName: activeSubject.name,
          chapterName: targetChapter ? targetChapter.name : 'General / Common Subject Source',
          chapterCode: targetChapter ? targetChapter.code : 'COMMON',
        }),
      });

      const data = (await resp.json()) as {
        title?: string;
        summary?: string;
        extractedText?: string;
        error?: string;
      };

      if (!resp.ok || !data.extractedText) {
        throw new Error(data.error || 'Extraction failed.');
      }

      await createMaterial(
        ownerId,
        activeSubject.id,
        targetChapter ? targetChapter.id : COMMON_CHAPTER_ID,
        {
          title: data.title || file.name,
          sourceType,
          fileName: file.name,
          fileSizeBytes: file.size,
          summary: data.summary || '',
          extractedText: data.extractedText,
          scope: isCommon ? 'common' : 'chapter',
        },
      );

      setStatusNotice(
        isCommon
          ? lang === 'bn'
            ? `"${file.name}" এই বিষয়ের সাধারণ/কমন সোর্স হিসেবে সফলভাবে সংরক্ষণ করা হয়েছে।`
            : `"${file.name}" saved as a general/common source for ${activeSubject.name}.`
          : lang === 'bn'
            ? `"${file.name}" সফলভাবে বিশ্লেষণ ও সংরক্ষণ করা হয়েছে।`
            : `"${file.name}" extracted and saved permanently.`,
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      if (isCommon) {
        setUploadingCommonFile(false);
        if (commonFileInputRef.current) commonFileInputRef.current.value = '';
      } else {
        setUploadingFile(false);
        if (chapterFileInputRef.current) chapterFileInputRef.current.value = '';
      }
    }
  };

  const handleSaveManualNote = async (
    e: React.FormEvent,
    targetChapter: Chapter | null,
  ) => {
    e.preventDefault();
    if (!activeSubject) return;
    const isCommon = targetChapter === null;
    const titleVal = isCommon ? commonNoteTitle.trim() : noteTitle.trim();
    const contentVal = isCommon ? commonNoteContent.trim() : noteContent.trim();
    if (!titleVal || !contentVal) return;

    if (isCommon) {
      setSavingCommonNote(true);
    } else {
      setSavingNote(true);
    }
    setStatusError(null);
    setStatusNotice(null);

    try {
      const resp = await fetch('/api/extract-material', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: titleVal,
          mimeType: 'text/plain',
          rawText: contentVal,
          subjectName: activeSubject.name,
          chapterName: targetChapter ? targetChapter.name : 'General / Common Subject Source',
          chapterCode: targetChapter ? targetChapter.code : 'COMMON',
        }),
      });
      const data = (await resp.json()) as {
        title?: string;
        summary?: string;
        extractedText?: string;
        error?: string;
      };

      const extracted = data.extractedText || contentVal;
      const summary = data.summary || extracted.slice(0, 260);

      await createMaterial(
        ownerId,
        activeSubject.id,
        targetChapter ? targetChapter.id : COMMON_CHAPTER_ID,
        {
          title: titleVal,
          sourceType: 'note',
          fileName: '',
          fileSizeBytes: new Blob([extracted]).size,
          summary,
          extractedText: extracted,
          scope: isCommon ? 'common' : 'chapter',
        },
      );

      if (isCommon) {
        setCommonNoteTitle('');
        setCommonNoteContent('');
      } else {
        setNoteTitle('');
        setNoteContent('');
      }
      setStatusNotice(
        isCommon
          ? lang === 'bn'
            ? 'সাধারণ/কমন নোটটি এই বিষয়ের জন্য স্থায়ীভাবে সংরক্ষিত হয়েছে।'
            : 'Common subject study note saved permanently.'
          : lang === 'bn'
            ? 'স্টাডি নোটটি সফলভাবে সংরক্ষিত হয়েছে।'
            : 'Study note saved permanently.',
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      if (isCommon) {
        setSavingCommonNote(false);
      } else {
        setSavingNote(false);
      }
    }
  };

  const saveImportedNoteText = async (
    rawText: string,
    titleLabel: string,
    targetChapter: Chapter | null,
  ) => {
    if (!activeSubject || !rawText.trim()) return;
    const isCommon = targetChapter === null;
    setImportingClipboard(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const resp = await fetch('/api/extract-material', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: titleLabel,
          mimeType: 'text/plain',
          rawText: rawText.trim(),
          subjectName: activeSubject.name,
          chapterName: targetChapter ? targetChapter.name : 'General / Common Subject Source',
          chapterCode: targetChapter ? targetChapter.code : 'COMMON',
        }),
      });
      const data = (await resp.json()) as {
        title?: string;
        summary?: string;
        extractedText?: string;
        error?: string;
      };
      const extracted = data.extractedText || rawText.trim();
      const summary = data.summary || extracted.slice(0, 260);
      await createMaterial(
        ownerId,
        activeSubject.id,
        targetChapter ? targetChapter.id : COMMON_CHAPTER_ID,
        {
          title: data.title || titleLabel,
          sourceType: 'note',
          fileName: '',
          fileSizeBytes: new Blob([extracted]).size,
          summary,
          extractedText: extracted,
          scope: isCommon ? 'common' : 'chapter',
        },
      );
      setStatusNotice(
        lang === 'bn'
          ? `"${data.title || titleLabel}" নোট অ্যাপ ক্লিপবোর্ড থেকে সফলভাবে ইম্পোর্ট হয়েছে।`
          : `"${data.title || titleLabel}" imported from clipboard successfully.`,
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportingClipboard(false);
    }
  };

  const handleClipboardImport = async (targetChapter: Chapter | null) => {
    if (!activeSubject) return;
    setStatusError(null);
    setStatusNotice(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find((t) => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              const ext = imgType.includes('png') ? 'png' : imgType.includes('webp') ? 'webp' : 'jpg';
              const file = new File([blob], `SamsungNote_${Date.now()}.${ext}`, { type: imgType });
              await uploadSourceFile(file, targetChapter);
              return;
            }
          }
          for (const item of items) {
            if (item.types.includes('text/plain')) {
              const blob = await item.getType('text/plain');
              const text = await blob.text();
              if (text.trim()) {
                const firstLine = text.trim().split('\n')[0].slice(0, 64) || 'Note App Clip';
                await saveImportedNoteText(text, firstLine, targetChapter);
                return;
              }
            }
          }
        } catch {
          // Fallback to readText below if browser restricts rich clipboard read
        }
      }

      if (navigator.clipboard && 'readText' in navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          const firstLine = text.trim().split('\n')[0].slice(0, 64) || 'Note App Clip';
          await saveImportedNoteText(text, firstLine, targetChapter);
          return;
        }
      }

      setStatusError(
        lang === 'bn'
          ? 'ক্লিপবোর্ডে কোনো নোট বা ছবি পাওয়া যায়নি। Samsung Notes বা অন্য নোট অ্যাপ থেকে কপি করে নিচের পেস্ট বক্সে Ctrl+V / Paste করুন।'
          : 'Nothing readable found in clipboard. Copy a note or page from Samsung Notes and paste into the box below.',
      );
    } catch {
      setStatusError(
        lang === 'bn'
          ? 'ব্রাউজার ক্লিপবোর্ড অনুমতি দেয়নি। নিচের পেস্ট বক্সে ক্লিক করে সরাসরি Paste (Ctrl+V) করুন।'
          : 'Browser blocked direct clipboard access. Click the paste box below and press Ctrl+V / Paste.',
      );
    }
  };

  const handlePasteFromNoteApp = async (
    e: React.ClipboardEvent<HTMLDivElement>,
    targetChapter: Chapter | null,
  ) => {
    e.preventDefault();
    const dt = e.clipboardData;
    if (!dt) return;

    const files = Array.from(dt.files || []);
    if (files.length > 0) {
      await uploadSourceFile(files[0], targetChapter);
      return;
    }

    const plainText = dt.getData('text/plain');
    if (plainText && plainText.trim()) {
      const firstLine = plainText.trim().split('\n')[0].slice(0, 64) || 'Imported Note';
      await saveImportedNoteText(plainText, firstLine, targetChapter);
    }
  };

  const renderExternalNoteAppImport = (targetChapter: Chapter | null) => {
    const isCommon = targetChapter === null;
    const isBusyHere = (isCommon ? uploadingCommonFile : uploadingFile) || importingClipboard;
    const fileInputRef = isCommon ? commonFileInputRef : chapterFileInputRef;

    return (
      <div className="space-y-4 bg-white p-5 rounded-xl border border-slate-200">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Option 1: Direct Samsung Notes / Word / Exported Document Picker */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Smartphone className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'Samsung Notes / নোট ফাইল ইম্পোর্ট'
                    : 'Import Samsung Notes / Exported Doc'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'bn'
                  ? 'Samsung Notes-এর .sdocx ফাইল, Word (.docx), PDF, HTML, RTF অথবা হাতে লেখা নোটের ছবি সরাসরি ইম্পোর্ট করুন (হাতের লেখা ও ডায়াগ্রাম OCR সহ)।'
                  : 'Import native Samsung Notes (.sdocx), Word (.docx), PDF, HTML, RTF, or handwritten note images with automatic OCR.'}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusyHere}
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isBusyHere ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>
                {lang === 'bn'
                  ? '.sdocx / .docx / PDF / ছবি নির্বাচন করুন'
                  : 'Choose .sdocx / .docx / PDF / Image'}
              </span>
            </button>
          </div>

          {/* Option 2: Smart Clipboard & Direct Paste */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ClipboardPaste className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'স্মার্ট ক্লিপবোর্ড ইম্পোর্ট (নোট/ছবি)'
                    : 'Smart Clipboard Import (Text or Page Image)'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'bn'
                  ? 'Samsung Notes, Google Keep, OneNote বা Notion থেকে লেখা বা নোটের স্ক্রিনশট কপি করে এক ক্লিকে ইম্পোর্ট করুন।'
                  : 'Copy notes or page screenshots from Samsung Notes, Keep, OneNote, or Notion and import in one tap.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusyHere}
                onClick={() => void handleClipboardImport(targetChapter)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-700" />
                <span>{lang === 'bn' ? 'ক্লিপবোর্ড থেকে নিন' : 'Import Clipboard'}</span>
              </button>
              <div
                tabIndex={0}
                role="textbox"
                aria-label={lang === 'bn' ? 'এখানে পেস্ট করুন' : 'Paste note or image here'}
                onPaste={(e) => void handlePasteFromNoteApp(e, targetChapter)}
                className="flex-1 px-3 py-2 text-xs text-center font-medium text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:text-slate-900 cursor-text select-none whitespace-nowrap"
              >
                {lang === 'bn' ? 'ক্লিক করে Ctrl+V পেস্ট করুন' : 'Click & Paste (Ctrl+V)'}
              </div>
            </div>
          </div>
        </div>

        {/* Option 3: Direct Android / Samsung Share Sheet Integration (PWA Web Share Target) */}
        <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <Share2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-slate-900">
                {lang === 'bn'
                  ? 'Samsung Notes থেকে সরাসরি "Share → প্রস্তুতি" চালু করুন'
                  : 'Enable Direct "Share → Prostuti" from Samsung Notes'}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isInstalled
                  ? lang === 'bn'
                    ? 'অ্যাপটি ইনস্টল করা আছে। এখন Samsung Notes-এ যেকোনো নোট খুলে Share → PDF/Image/Word → "Prostuti" নির্বাচন করলেই সরাসরি এখানে ইম্পোর্ট পপ-আপ খুলবে।'
                    : 'App is installed. In Samsung Notes, open any note and tap Share → PDF/Image/Word → "Prostuti" to send directly here.'
                  : isIOS
                    ? lang === 'bn'
                      ? 'Safari-এর Share বাটন থেকে "Add to Home Screen" করলে অ্যাপটি ডিভাইসে যুক্ত হবে।'
                      : 'Tap Share → "Add to Home Screen" in Safari to install Prostuti on your device.'
                    : lang === 'bn'
                      ? 'অ্যাপটি আপনার Samsung ফোন/ট্যাবলেট বা পিসিতে ইনস্টল করলে Android-এর Share মেনুতে "Prostuti" যুক্ত হবে—তখন Samsung Notes থেকে সরাসরি ফাইল শেয়ার করা যাবে।'
                      : 'Install Prostuti on your Samsung phone, tablet, or desktop to register it in your OS Share menu for 1-tap Samsung Notes sharing.'}
              </p>
            </div>
          </div>

          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'অ্যাপ ইনস্টল করুন' : 'Install App'}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderMaterialRow = (mat: Material) => {
    const openText = viewingMaterialId === mat.id;
    return (
      <div key={mat.id} className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700 shrink-0" />
              <h5 className="text-sm font-semibold text-slate-900 truncate">
                {mat.title}
              </h5>
            </div>
            <div className="mt-1 pl-6 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span className="uppercase">{mat.sourceType}</span>
              <span aria-hidden="true">·</span>
              <span>{formatFileSize(mat.fileSizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {mat.extractedText.length.toLocaleString()}{' '}
                {lang === 'bn' ? 'অক্ষর' : 'chars'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setViewingMaterialId(openText ? null : mat.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {openText
                  ? lang === 'bn'
                    ? 'বন্ধ'
                    : 'Hide'
                  : lang === 'bn'
                    ? 'দেখুন'
                    : 'View'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void deleteMaterial(mat.id)}
              className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
              aria-label="Delete source material"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {mat.summary && (
          <p className="pl-6 text-xs text-slate-600 leading-relaxed">
            {mat.summary}
          </p>
        )}
        {openText && (
          <div className="ml-6 p-3.5 bg-slate-50 border border-slate-200 rounded-lg max-h-64 overflow-y-auto">
            <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
              {mat.extractedText}
            </pre>
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // PAGE 2: DEDICATED SUBJECT CHAPTERS PAGE (Direct Navigation, No Scrolling)
  // ============================================================================
  if (activeSubject) {
    const chapterSpecificMatsCount = materials.filter(
      (m) =>
        m.subjectId === activeSubject.id &&
        m.chapterId !== COMMON_CHAPTER_ID &&
        m.scope !== 'common',
    ).length;

    return (
      <div className="space-y-6">
        {/* Top Back Navigation Bar & Quick Subject Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackToSubjectsGrid}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'bn' ? 'সব বিষয়ে ফিরে যান' : 'Back to All Subjects'}</span>
          </button>

          {subjects.length > 1 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="quick-subject-switch"
                className="text-xs font-medium text-slate-500 whitespace-nowrap"
              >
                {lang === 'bn' ? 'অন্য বিষয়:' : 'Switch Subject:'}
              </label>
              <select
                id="quick-subject-switch"
                value={activeSubject.id}
                onChange={(e) => handleOpenSubject(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Dedicated Subject Header Card */}
        <div
          className={`rounded-xl border overflow-hidden ${activeSubjectTheme.cardBg} ${activeSubjectTheme.cardBorder}`}
        >
          <div className={`h-2 w-full ${activeSubjectTheme.headerBand}`} />
          <div className="p-6 flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-semibold tabular-nums">
                <span className={activeSubjectTheme.accentText}>{activeSubject.code}</span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="text-slate-700 font-sans">
                  {subjectChapters.length}{' '}
                  {lang === 'bn' ? 'টি চ্যাপ্টার' : 'Chapters'}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="text-slate-700 font-sans">
                  {commonSubjectMaterials.length}{' '}
                  {lang === 'bn' ? 'কমন সোর্স' : 'Common Sources'}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="text-slate-700 font-sans">
                  {chapterSpecificMatsCount}{' '}
                  {lang === 'bn' ? 'চ্যাপ্টার সোর্স' : 'Chapter Sources'}
                </span>
              </div>

              <h1 className="text-2xl font-bold text-slate-900 leading-tight">
                {activeSubject.name}
              </h1>

              {activeSubject.description && (
                <p className="text-sm text-slate-700 leading-relaxed max-w-3xl">
                  {activeSubject.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingChapterId(null);
                  setChName('');
                  setChCode(
                    `${activeSubject.code.split('-')[0] || 'CH'}-${String(
                      subjectChapters.length + 1,
                    ).padStart(2, '0')}`,
                  );
                  setChDesc('');
                  setChColor(activeSubjectTheme.key);
                  setShowAddChapter((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'নতুন চ্যাপ্টার' : 'Add Chapter'}</span>
              </button>

              <button
                type="button"
                onClick={() => onAskAiChat(activeSubject.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                <span>{lang === 'bn' ? 'এআই চ্যাট' : 'AI Chat'}</span>
              </button>

              <button
                type="button"
                disabled={subjectChapters.length === 0}
                onClick={() => onStartGeminiLiveTest(activeSubject.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" />
                <span>{lang === 'bn' ? 'জেমিনি টেস্ট' : 'Gemini Test'}</span>
              </button>

              <button
                type="button"
                disabled={subjectChapters.length === 0}
                onClick={() => onStartExamForSubject(activeSubject.id, undefined, 'oral')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-rose-600" />
                <span>{lang === 'bn' ? 'মৌখিক পরীক্ষা' : 'Oral Viva'}</span>
              </button>

              <button
                type="button"
                disabled={subjectChapters.length === 0}
                onClick={() => onStartExamForSubject(activeSubject.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'এই বিষয়ে পরীক্ষা দিন' : 'Start Exam'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Status Alerts */}
        {statusError && (
          <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              className="text-red-600 hover:text-red-800 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {statusNotice && (
          <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* GENERAL / COMMON SUBJECT SOURCES PANEL */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="p-2 bg-slate-100 rounded-lg text-slate-700 shrink-0 mt-0.5">
                <FolderOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    {lang === 'bn'
                      ? 'সাধারণ / কমন সোর্স ম্যাটেরিয়াল (সম্পূর্ণ বিষয়ের জন্য)'
                      : 'General / Common Subject Sources (All Chapters)'}
                  </h2>
                  <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                    ({commonSubjectMaterials.length})
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                  {lang === 'bn'
                    ? 'সম্পূর্ণ পাঠ্যবইয়ের PDF, সিলেবাস, ফর্মুলা শিট বা সাধারণ নোট এখানে আপলোড করুন—এই বিষয়ের যেকোনো চ্যাপ্টারের পরীক্ষায় এগুলো স্বয়ংক্রিয়ভাবে ব্যবহৃত হবে।'
                    : 'Upload full textbooks, syllabi, formula sheets, or shared study notes here — they are automatically included in exams for any chapter in this subject.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCommonUpload((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {showCommonUpload
                  ? lang === 'bn'
                    ? 'আপলোড বন্ধ করুন'
                    : 'Close Upload'
                  : lang === 'bn'
                    ? 'কমন সোর্স আপলোড করুন'
                    : 'Upload Common Source'}
              </span>
              {showCommonUpload ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showCommonUpload && (
            <div className="px-6 pb-5 pt-4 border-t border-slate-100 bg-slate-50/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-700">
                  {lang === 'bn'
                    ? 'কমন ফাইল বা নোট নির্বাচন করুন'
                    : 'Choose Common Source Input'}
                </span>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCommonInputMode('file')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      commonInputMode === 'file'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ফাইল আপলোড' : 'Upload File'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommonInputMode('apps')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      commonInputMode === 'apps'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'bn' ? 'Samsung Notes / নোট অ্যাপ' : 'Samsung Notes & Apps'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommonInputMode('note')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      commonInputMode === 'note'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'কমন নোট পেস্ট করুন' : 'Paste Common Notes'}</span>
                  </button>
                </div>
              </div>

              <input
                ref={commonFileInputRef}
                type="file"
                accept=".pdf,.docx,.sdocx,.txt,.md,.html,.htm,.rtf,.csv,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadSourceFile(file, null);
                }}
              />

              {commonInputMode === 'file' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const file = e.dataTransfer.files?.[0];
                    if (file) void uploadSourceFile(file, null);
                  }}
                  className="border border-dashed border-slate-300 rounded-xl p-6 text-center bg-white"
                >
                  {uploadingCommonFile ? (
                    <div className="py-2 flex flex-col items-center gap-2">
                      <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
                      <p className="text-sm font-semibold text-slate-900">
                        {lang === 'bn'
                          ? 'কমন সোর্স বিশ্লেষণ ও সংরক্ষণ করা হচ্ছে...'
                          : 'Extracting and saving common source...'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <Upload className="w-5 h-5 text-slate-500 mx-auto" />
                      <p className="text-sm font-semibold text-slate-900">
                        {lang === 'bn'
                          ? 'PDF বই, Samsung Notes (.sdocx), Word (.docx), সিলেবাস বা ছবি আপলোড করুন'
                          : 'Drop a shared PDF, Samsung Notes (.sdocx), Word (.docx), syllabus, or image'}
                      </p>
                      <button
                        type="button"
                        onClick={() => commonFileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'ফাইল নির্বাচন করুন' : 'Choose File'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : commonInputMode === 'apps' ? (
                renderExternalNoteAppImport(null)
              ) : (
                <form
                  onSubmit={(e) => void handleSaveManualNote(e, null)}
                  className="space-y-3 bg-white p-4 rounded-xl border border-slate-200"
                >
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={commonNoteTitle}
                    onChange={(e) => setCommonNoteTitle(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'কমন নোটের শিরোনাম (যেমন: গুরুত্বপূর্ণ সূত্রাবলি / সিলেবাস)'
                        : 'Common note title (e.g., Master Formula Sheet / Syllabus)'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <textarea
                    required
                    rows={4}
                    maxLength={58000}
                    value={commonNoteContent}
                    onChange={(e) => setCommonNoteContent(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'পুরো বিষয়ের জন্য প্রযোজ্য সূত্র, সংজ্ঞা বা রেফারেন্স নোট এখানে লিখুন...'
                        : 'Paste subject-wide formulas, definitions, or syllabus notes...'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={savingCommonNote}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {savingCommonNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {lang === 'bn' ? 'কমন নোট সংরক্ষণ করুন' : 'Save Common Note'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}

          {commonSubjectMaterials.length > 0 && (
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {commonSubjectMaterials.map((mat) => renderMaterialRow(mat))}
            </div>
          )}
        </section>

        {/* Inline Add/Edit Chapter Form */}
        {showAddChapter && (
          <form
            onSubmit={handleSaveChapter}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {editingChapterId
                  ? lang === 'bn'
                    ? 'চ্যাপ্টার সম্পাদনা করুন'
                    : 'Edit Chapter'
                  : lang === 'bn'
                    ? 'নতুন চ্যাপ্টার যোগ করুন'
                    : 'Add New Chapter'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowAddChapter(false);
                  setEditingChapterId(null);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'bn' ? 'চ্যাপ্টার কোড *' : 'Chapter Code *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={chCode}
                  onChange={(e) => setChCode(e.target.value)}
                  placeholder="CH-01"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'bn' ? 'চ্যাপ্টারের নাম *' : 'Chapter Name *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'যেমন: ভেক্টর ও গতিবিদ্যা'
                      : 'e.g., Vectors & Kinematics'
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {lang === 'bn' ? 'টপিক নোট (ঐচ্ছিক)' : 'Topic Note (Optional)'}
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={chDesc}
                  onChange={(e) => setChDesc(e.target.value)}
                  placeholder={lang === 'bn' ? 'মূল অধ্যায়/সূত্র' : 'Key subtopics'}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600">
                  {lang === 'bn' ? 'বক্সের রঙ:' : 'Box Color:'}
                </span>
                {SUBJECT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setChColor(c)}
                    className={`w-6 h-6 rounded-md ${COLOR_THEMES[c].swatchBg} flex items-center justify-center cursor-pointer ${
                      chColor === c ? 'ring-2 ring-offset-2 ring-slate-900' : 'opacity-80'
                    }`}
                  >
                    {chColor === c && <Check className="w-3 h-3 text-white" />}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {editingChapterId
                      ? lang === 'bn'
                        ? 'আপডেট করুন'
                        : 'Update Chapter'
                      : lang === 'bn'
                        ? 'চ্যাপ্টার যোগ করুন'
                        : 'Add Chapter'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddChapter(false);
                    setEditingChapterId(null);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* CHAPTERS LIST WITH DRAG-AND-DROP & MOVE UP/DOWN */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn'
                ? `চ্যাপ্টার তালিকা (${subjectChapters.length})`
                : `Chapters (${subjectChapters.length})`}
            </h2>
            {subjectChapters.length > 1 && (
              <p className="text-xs text-slate-500">
                {lang === 'bn'
                  ? 'ক্রম পরিবর্তন করতে চ্যাপ্টার ড্র্যাগ-এন্ড-ড্রপ করুন অথবা ↑ / ↓ বাটন ব্যবহার করুন।'
                  : 'Drag & drop chapters or use the ↑ / ↓ buttons to change chapter order.'}
              </p>
            )}
          </div>

          {subjectChapters.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">
                {lang === 'bn'
                  ? 'এই বিষয়ে এখনো কোনো চ্যাপ্টার নেই। উপরের "নতুন চ্যাপ্টার" বাটন দিয়ে চ্যাপ্টারের নাম ও কোড যোগ করুন।'
                  : 'No chapters under this subject yet. Click "Add Chapter" above to create your first chapter box.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingChapterId(null);
                  setChName('');
                  setChCode(`${activeSubject.code.split('-')[0] || 'CH'}-01`);
                  setChDesc('');
                  setChColor(activeSubjectTheme.key);
                  setShowAddChapter(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'প্রথম চ্যাপ্টার যোগ করুন' : 'Add First Chapter'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {subjectChapters.map((ch, chIdx) => {
                const chTheme = getColorTheme(
                  ch.color || activeSubject.color,
                  chIdx,
                );
                const chMats = materials.filter((m) => m.chapterId === ch.id);
                const isExpanded = expandedChapterId === ch.id;
                const srsLabel = formatSrsDueLabel(
                  ch.nextReviewAtMs,
                  ch.reviewCount,
                  lang,
                );
                const isDragging = draggedChapterId === ch.id;
                const isDropTarget =
                  dragOverChapterId === ch.id &&
                  draggedChapterId !== null &&
                  draggedChapterId !== ch.id;

                return (
                  <div
                    key={ch.id}
                    draggable={!isExpanded && !busy}
                    onDragStart={(e) => {
                      if (isExpanded) return;
                      setDraggedChapterId(ch.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', ch.id);
                    }}
                    onDragOver={(e) => {
                      if (!draggedChapterId || draggedChapterId === ch.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverChapterId !== ch.id) {
                        setDragOverChapterId(ch.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverChapterId === ch.id) {
                        setDragOverChapterId(null);
                      }
                    }}
                    onDrop={(e) => {
                      if (!draggedChapterId) return;
                      e.preventDefault();
                      void handleDropChapter(ch.id);
                    }}
                    onDragEnd={() => {
                      setDraggedChapterId(null);
                      setDragOverChapterId(null);
                    }}
                    className={`rounded-xl border overflow-hidden transition-all ${chTheme.cardBg} ${chTheme.cardBorder} ${
                      isDragging ? 'opacity-50 scale-[0.99]' : ''
                    } ${isDropTarget ? 'ring-2 ring-blue-600 ring-offset-2' : ''}`}
                  >
                    <div className="p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {/* Drag Handle & Order Controls */}
                          {subjectChapters.length > 1 && (
                            <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                              <div
                                title={
                                  lang === 'bn'
                                    ? 'ড্র্যাগ করে ক্রম পরিবর্তন করুন'
                                    : 'Drag to reorder chapter'
                                }
                                className={`p-1 rounded text-slate-400 ${
                                  isExpanded
                                    ? 'opacity-40 cursor-not-allowed'
                                    : 'hover:text-slate-700 cursor-grab active:cursor-grabbing'
                                }`}
                              >
                                <GripVertical className="w-4 h-4" />
                              </div>
                              <div className="flex items-center gap-0.5 bg-white/80 border border-slate-200/80 rounded-md p-0.5">
                                <button
                                  type="button"
                                  disabled={chIdx === 0 || busy}
                                  onClick={() => void handleMoveChapter(chIdx, -1)}
                                  title={lang === 'bn' ? 'উপরে নিন' : 'Move up'}
                                  aria-label="Move chapter up"
                                  className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-30 rounded cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    chIdx === subjectChapters.length - 1 || busy
                                  }
                                  onClick={() => void handleMoveChapter(chIdx, 1)}
                                  title={lang === 'bn' ? 'নিচে নিন' : 'Move down'}
                                  aria-label="Move chapter down"
                                  className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-30 rounded cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-semibold tabular-nums">
                              <span className="text-slate-500">#{chIdx + 1}</span>
                              <span aria-hidden="true" className="text-slate-400">
                                ·
                              </span>
                              <span className={chTheme.accentText}>{ch.code}</span>
                              <span aria-hidden="true" className="text-slate-400">
                                ·
                              </span>
                              <span className="text-slate-700 font-sans">
                                {chMats.length}{' '}
                                {lang === 'bn' ? 'টি সোর্স ম্যাটেরিয়াল' : 'source file(s)'}
                              </span>
                              <span aria-hidden="true" className="text-slate-400">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-slate-700 font-sans">
                                <Clock className="w-3.5 h-3.5" />
                                {srsLabel}
                              </span>
                            </div>

                            <h3 className="text-lg font-bold text-slate-900 leading-snug">
                              {ch.name}
                            </h3>

                            {ch.description && (
                              <p className="text-sm text-slate-700 leading-relaxed">
                                {ch.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Chapter Large Box Actions */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedChapterId(isExpanded ? null : ch.id)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300/80 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'bn'
                                ? `সোর্স ও PDF (${chMats.length})`
                                : `Sources & PDFs (${chMats.length})`}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onAskAiChat(activeSubject.id, ch.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300/80 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                            title={lang === 'bn' ? 'এই চ্যাপ্টার নিয়ে এআই-কে জিজ্ঞাসা করুন' : 'Ask AI about this chapter'}
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                            <span>{lang === 'bn' ? 'এআই চ্যাট' : 'Ask AI'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onStartExamForSubject(activeSubject.id, ch.id, 'oral')
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300/80 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                            title={lang === 'bn' ? 'মৌখিক পরীক্ষা' : 'Oral Viva'}
                          >
                            <Mic className="w-3.5 h-3.5 text-rose-600" />
                            <span>{lang === 'bn' ? 'মৌখিক' : 'Viva'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onStartExamForSubject(activeSubject.id, ch.id)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'পরীক্ষা দিন' : 'Take Exam'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setColorPickerChId(colorPickerChId === ch.id ? null : ch.id)
                            }
                            className="p-2 text-slate-600 hover:text-slate-900 bg-white/70 rounded-lg cursor-pointer"
                            title={lang === 'bn' ? 'বক্সের রঙ বদলান' : 'Change box color'}
                            aria-label="Change chapter color"
                          >
                            <Palette className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteChId === ch.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteChapter(ch.id)}
                                disabled={busy}
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                              >
                                {lang === 'bn' ? 'মুছুন' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChId(null)}
                                className="p-1.5 text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStartEditChapter(ch)}
                                className="p-2 text-slate-600 hover:text-slate-900 bg-white/70 rounded-lg cursor-pointer"
                                aria-label="Edit chapter"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChId(ch.id)}
                                className="p-2 text-slate-600 hover:text-red-700 bg-white/70 rounded-lg cursor-pointer"
                                aria-label="Delete chapter"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Inline Chapter Color Swatch Picker */}
                      {colorPickerChId === ch.id && (
                        <div className="p-3 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-slate-600 mr-1">
                            {lang === 'bn' ? 'চ্যাপ্টারের রঙ:' : 'Chapter color:'}
                          </span>
                          {SUBJECT_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => {
                                void updateChapterColor(ch.id, c);
                                setColorPickerChId(null);
                              }}
                              className={`w-6 h-6 rounded-md ${COLOR_THEMES[c].swatchBg} flex items-center justify-center cursor-pointer ${
                                chTheme.key === c
                                  ? 'ring-2 ring-offset-1 ring-slate-900'
                                  : ''
                              }`}
                            >
                              {chTheme.key === c && (
                                <Check className="w-3 h-3 text-white" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Expanded Source Materials Workbench inside the Chapter */}
                    {isExpanded && (
                      <div className="bg-white border-t border-slate-200 p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h4 className="text-sm font-bold text-slate-900">
                            {lang === 'bn'
                              ? 'পিডিএফ, ছবি ও স্টাডি নোট আপলোড করুন'
                              : 'Upload PDFs, Textbook Images, or Study Notes'}
                          </h4>

                          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setMaterialInputMode('file')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                materialInputMode === 'file'
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{lang === 'bn' ? 'ফাইল আপলোড' : 'Upload File'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMaterialInputMode('apps')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                materialInputMode === 'apps'
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'bn'
                                  ? 'Samsung Notes / নোট অ্যাপ'
                                  : 'Samsung Notes & Apps'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMaterialInputMode('note')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                materialInputMode === 'note'
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <StickyNote className="w-3.5 h-3.5" />
                              <span>{lang === 'bn' ? 'নোট পেস্ট করুন' : 'Paste Notes'}</span>
                            </button>
                          </div>
                        </div>

                        <input
                          ref={chapterFileInputRef}
                          type="file"
                          accept=".pdf,.docx,.sdocx,.txt,.md,.html,.htm,.rtf,.csv,image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadSourceFile(file, ch);
                          }}
                        />

                        {materialInputMode === 'file' ? (
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const file = e.dataTransfer.files?.[0];
                              if (file) void uploadSourceFile(file, ch);
                            }}
                            className="border border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70"
                          >
                            {uploadingFile ? (
                              <div className="py-3 flex flex-col items-center gap-2">
                                <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
                                <p className="text-sm font-semibold text-slate-900">
                                  {lang === 'bn'
                                    ? 'সোর্স ফাইল বিশ্লেষণ ও সংরক্ষণ করা হচ্ছে...'
                                    : 'Extracting and indexing source file...'}
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                <Upload className="w-5 h-5 text-slate-500 mx-auto" />
                                <p className="text-sm font-semibold text-slate-900">
                                  {lang === 'bn'
                                    ? 'PDF, Samsung Notes (.sdocx), Word (.docx), ছবি বা টেক্সট ফাইল আপলোড করুন'
                                    : 'Drop a PDF, Samsung Notes (.sdocx), Word (.docx), image, or text file'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => chapterFileInputRef.current?.click()}
                                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>{lang === 'bn' ? 'ফাইল নির্বাচন করুন' : 'Choose File'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ) : materialInputMode === 'apps' ? (
                          renderExternalNoteAppImport(ch)
                        ) : (
                          <form
                            onSubmit={(e) => void handleSaveManualNote(e, ch)}
                            className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200"
                          >
                            <input
                              type="text"
                              required
                              maxLength={180}
                              value={noteTitle}
                              onChange={(e) => setNoteTitle(e.target.value)}
                              placeholder={
                                lang === 'bn'
                                  ? 'নোটের শিরোনাম (যেমন: লেকচার ০১)'
                                  : 'Note title (e.g., Lecture 01)'
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                            <textarea
                              required
                              rows={4}
                              maxLength={58000}
                              value={noteContent}
                              onChange={(e) => setNoteContent(e.target.value)}
                              placeholder={
                                lang === 'bn'
                                  ? 'নোট, সংজ্ঞা বা সূত্র এখানে পেস্ট করুন...'
                                  : 'Paste study notes, formulas, or reading excerpts...'
                              }
                              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                            <button
                              type="submit"
                              disabled={savingNote}
                              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                            >
                              {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{lang === 'bn' ? 'নোট সংরক্ষণ করুন' : 'Save Note'}</span>
                            </button>
                          </form>
                        )}

                        {chMats.length > 0 && (
                          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                            {chMats.map((mat) => renderMaterialRow(mat))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ============================================================================
  // PAGE 1: CUSTOMIZABLE COLORFUL SUBJECTS GRID PAGE
  // ============================================================================
  const gridClass =
    gridCols === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : gridCols === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="space-y-8">
      {/* Page Header & Grid Layout Customizer */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {lang === 'bn'
              ? 'কাস্টমাইজযোগ্য বিষয় গ্রিড'
              : 'Customizable Subject Grid'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'যেকোনো বিষয় কার্ডে সরাসরি ক্লিক করলেই সেই বিষয়ের নির্দিষ্ট চ্যাপ্টার ও কমন সোর্স পেজ খুলে যাবে।'
              : 'Click directly on any subject card to navigate straight into its dedicated chapters and common sources page.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Grid Column Customizer */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <LayoutGrid className="w-3.5 h-3.5 text-slate-500 ml-2 mr-1" />
            {([2, 3, 4] as const).map((cols) => (
              <button
                key={cols}
                type="button"
                onClick={() => setGridCols(cols)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  gridCols === cols
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cols} {lang === 'bn' ? 'কলাম' : 'col'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingSubjectId(null);
              setSubName('');
              setSubCode('');
              setSubDesc('');
              setSubColor(SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]);
              setShowAddSubject((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নতুন বিষয় যোগ করুন' : 'Add Subject'}</span>
          </button>
        </div>
      </div>

      {statusError && (
        <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => setStatusError(null)}
            className="text-red-600 hover:text-red-800 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inline Subject Create/Edit Panel */}
      {showAddSubject && (
        <form
          onSubmit={handleSaveSubject}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {editingSubjectId
                ? lang === 'bn'
                  ? 'বিষয় সম্পাদনা করুন'
                  : 'Edit Subject'
                : lang === 'bn'
                  ? 'নতুন বিষয় তৈরি করুন'
                  : 'Create New Subject'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowAddSubject(false);
                setEditingSubjectId(null);
              }}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {lang === 'bn' ? 'বিষয়ের নাম *' : 'Subject Name *'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder={lang === 'bn' ? 'যেমন: পদার্থবিজ্ঞান' : 'e.g., Physics'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {lang === 'bn' ? 'বিষয় কোড *' : 'Subject Code *'}
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="PHY-101"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {lang === 'bn' ? 'সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)' : 'Syllabus Note (Optional)'}
              </label>
              <input
                type="text"
                maxLength={300}
                value={subDesc}
                onChange={(e) => setSubDesc(e.target.value)}
                placeholder={lang === 'bn' ? 'মূল সিলেবাস বা অধ্যায়সমূহ' : 'Core syllabus focus'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-600 mr-1">
                {lang === 'bn' ? 'কার্ডের রঙ:' : 'Card Color:'}
              </span>
              {SUBJECT_COLORS.map((c) => {
                const tok = COLOR_THEMES[c];
                const picked = subColor === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSubColor(c)}
                    title={lang === 'bn' ? tok.labelBn : tok.labelEn}
                    className={`w-7 h-7 rounded-lg ${tok.swatchBg} flex items-center justify-center transition-transform cursor-pointer ${
                      picked ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {picked && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save Subject'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddSubject(false);
                  setEditingSubjectId(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Customizable Colorful Subjects Grid */}
      {subjects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <BookMarked className="w-9 h-9 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-base font-bold text-slate-900">
              {lang === 'bn' ? 'এখনো কোনো বিষয় যোগ করা হয়নি' : 'No subjects yet'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {lang === 'bn'
                ? 'উপরের বাটনে ক্লিক করে নিজের বিষয় যোগ করুন অথবা এক ক্লিকে ৬টি রঙিন নমুনা বিষয় লোড করুন।'
                : 'Add your own subjects above or load 6 colorful starter subjects in one click.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedStarterSubjects}
            disabled={seedingStarters}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {seedingStarters && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {lang === 'bn'
                ? '৬টি রঙিন নমুনা বিষয় যোগ করুন'
                : 'Load 6 Colorful Starter Subjects'}
            </span>
          </button>
        </div>
      ) : (
        <div className={`grid ${gridClass} gap-5`}>
          {subjects.map((sub, idx) => {
            const theme = getColorTheme(sub.color, idx);
            const subChCount = chapters.filter((c) => c.subjectId === sub.id).length;
            const subCommonCount = materials.filter(
              (m) =>
                m.subjectId === sub.id &&
                (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
            ).length;
            const subTotalMatCount = materials.filter((m) => m.subjectId === sub.id).length;
            const subAtts = attempts.filter((a) => a.subjectId === sub.id);
            const subAvg =
              subAtts.length > 0
                ? Math.round(
                    subAtts.reduce((s, a) => s + a.percentage, 0) / subAtts.length,
                  )
                : null;

            return (
              <div
                key={sub.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenSubject(sub.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenSubject(sub.id);
                  }
                }}
                className={`group rounded-xl border overflow-hidden transition-all flex flex-col justify-between cursor-pointer hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${theme.cardBg} ${theme.cardBorder} ${theme.cardHoverBg}`}
              >
                {/* Colorful Top Band */}
                <div className={`h-2 w-full ${theme.headerBand}`} />

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-left min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-mono font-semibold tabular-nums">
                          <span className={theme.accentText}>{sub.code}</span>
                          {subAvg !== null && (
                            <>
                              <span aria-hidden="true" className="text-slate-400">
                                ·
                              </span>
                              <span className="text-slate-700">
                                {lang === 'bn' ? `গড় ${subAvg}%` : `Avg ${subAvg}%`}
                              </span>
                            </>
                          )}
                        </div>
                        <h2 className="mt-1 text-lg font-bold text-slate-900 leading-snug group-hover:underline decoration-slate-400 underline-offset-4">
                          {sub.name}
                        </h2>
                      </div>

                      {/* Reorder & Color Controls (stopPropagation so they never navigate) */}
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={idx === 0 || busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveSubject(idx, -1);
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded cursor-pointer"
                          title={lang === 'bn' ? 'বামে সরান' : 'Move earlier'}
                          aria-label="Move subject earlier"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === subjects.length - 1 || busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveSubject(idx, 1);
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded cursor-pointer"
                          title={lang === 'bn' ? 'ডানে সরান' : 'Move later'}
                          aria-label="Move subject later"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setColorPickerSubId(colorPickerSubId === sub.id ? null : sub.id);
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                          title={lang === 'bn' ? 'রঙ বদলান' : 'Change color'}
                          aria-label="Change subject color"
                        >
                          <Palette className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {sub.description && (
                      <p className="mt-1.5 text-xs text-slate-700 line-clamp-2 leading-relaxed">
                        {sub.description}
                      </p>
                    )}

                    {/* Inline Color Swatch Picker */}
                    {colorPickerSubId === sub.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-3 p-2.5 bg-white/90 border border-slate-200 rounded-lg flex flex-wrap items-center gap-1.5"
                      >
                        {SUBJECT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void updateSubjectColor(sub.id, c);
                              setColorPickerSubId(null);
                            }}
                            className={`w-6 h-6 rounded-md ${COLOR_THEMES[c].swatchBg} flex items-center justify-center cursor-pointer ${
                              theme.key === c ? 'ring-2 ring-offset-1 ring-slate-900' : ''
                            }`}
                            aria-label={`Set color ${c}`}
                          >
                            {theme.key === c && <Check className="w-3 h-3 text-white" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Footer Metadata & Actions */}
                  <div className="pt-3 border-t border-slate-900/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-700 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                      <span>
                        {subChCount} {lang === 'bn' ? 'চ্যাপ্টার' : 'ch'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {subTotalMatCount} {lang === 'bn' ? 'সোর্স' : 'src'}
                      </span>
                      {subCommonCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={theme.accentText}>
                            {subCommonCount} {lang === 'bn' ? 'কমন' : 'common'}
                          </span>
                        </>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenSubject(sub.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-white/85 text-slate-900 hover:bg-white border border-slate-300/70 transition-colors cursor-pointer"
                      >
                        <span>{lang === 'bn' ? 'খুলুন' : 'Open'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteSubId === sub.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSubject(sub.id);
                            }}
                            disabled={busy}
                            className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                          >
                            {lang === 'bn' ? 'মুছুন' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteSubId(null);
                            }}
                            className="p-1 text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartEditSubject(sub, idx);
                            }}
                            className="p-1.5 text-slate-600 hover:text-slate-900 rounded cursor-pointer"
                            aria-label="Edit subject"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteSubId(sub.id);
                            }}
                            className="p-1.5 text-slate-600 hover:text-red-700 rounded cursor-pointer"
                            aria-label="Delete subject"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
