import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }
  throw lastErr;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

type CoreDifficulty = 'easy' | 'medium' | 'hard';
type ExamMode = 'mcq' | 'true_false' | 'written' | 'quiz' | 'oral';
type QType = 'mcq' | 'true_false' | 'written' | 'short_answer' | 'oral';
type WrittenCategory = 'definition_derivation_explanation' | 'math_problem';
type WrittenSetPosition = 'a' | 'b' | 'c';

interface ExtractMaterialBody {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  rawText?: string;
  subjectName?: string;
  chapterName?: string;
  chapterCode?: string;
}

interface GenerateExamChapterInput {
  id: string;
  code: string;
  name: string;
  materials: Array<{ title: string; extractedText: string }>;
}

interface GenerateExamBody {
  subjectName: string;
  subjectCode?: string;
  chapters: GenerateExamChapterInput[];
  examType: ExamMode;
  questionCount: number;
  writtenSetCount?: number;
  difficulty: CoreDifficulty | 'adaptive';
  startingDifficulty?: CoreDifficulty;
  language: 'bn' | 'en' | 'auto';
}

interface EvaluateQuestionInput {
  id: string;
  questionType: QType;
  chapterLabel: string;
  questionText: string;
  options: string[];
  correctAnswer: string;
  rubric?: string;
  explanation: string;
  maxMarks: number;
  userAnswer: string;
  setNumber?: number;
  setPosition?: WrittenSetPosition;
  writtenCategory?: WrittenCategory;
}

interface EvaluateExamBody {
  subjectName: string;
  examType: ExamMode;
  language: 'bn' | 'en' | 'auto';
  questions: EvaluateQuestionInput[];
}

interface TranscribeAudioBody {
  base64Audio?: string;
  mimeType?: string;
  language?: 'bn' | 'en' | 'auto';
}

interface NextAdaptiveBody {
  subjectName: string;
  subjectCode?: string;
  chapters: GenerateExamChapterInput[];
  examType: ExamMode;
  language: 'bn' | 'en' | 'auto';
  currentDifficulty: CoreDifficulty;
  currentQuestion: EvaluateQuestionInput;
  previousQuestionTexts: string[];
  needNextQuestion: boolean;
  nextQuestionIndex: number;
}

type LiveTestStyle = 'mixed' | 'mcq' | 'written' | 'true_false' | 'math_problem';

interface LiveTestQuestionBody {
  subjectName: string;
  subjectCode?: string;
  chapters: GenerateExamChapterInput[];
  style: LiveTestStyle;
  difficulty: CoreDifficulty;
  language: 'bn' | 'en' | 'auto';
  previousQuestionTexts?: string[];
  questionIndex?: number;
}

interface LiveTestEvaluateBody {
  subjectName: string;
  language: 'bn' | 'en' | 'auto';
  currentDifficulty: CoreDifficulty;
  question: EvaluateQuestionInput;
}

interface GeminiChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface GeminiChatBody {
  subjectName?: string;
  subjectCode?: string;
  scopeLabel?: string;
  chapters?: GenerateExamChapterInput[];
  messages: GeminiChatMessage[];
  language?: 'bn' | 'en';
}

function stripXmlAndHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|w:p|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function stripRtf(raw: string): string {
  return raw
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
    .replace(/\\[a-z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractFromOfficeOrSamsungArchive(base64Data: string): Promise<{
  text: string;
  images: Array<{ mimeType: string; data: string }>;
}> {
  const buf = Buffer.from(base64Data, 'base64');
  if (buf.length > 16 * 1024 * 1024) {
    throw new Error('Archive exceeds 15 MB limit.');
  }
  const zip = await JSZip.loadAsync(buf);
  const entryNames = Object.keys(zip.files).slice(0, 120);

  let totalDecompressed = 0;
  const maxTotalBytes = 15 * 1024 * 1024;
  const textParts: string[] = [];
  const images: Array<{ mimeType: string; data: string }> = [];

  // 1. Word DOCX primary document
  if (zip.files['word/document.xml'] && !zip.files['word/document.xml'].dir) {
    const xmlStr = await zip.files['word/document.xml'].async('string');
    totalDecompressed += xmlStr.length;
    const cleaned = stripXmlAndHtml(xmlStr);
    if (cleaned) textParts.push(cleaned);
  }

  // 2. Samsung Notes (.sdocx) & generic note archives: scan XML/TXT/JSON text entries and embedded page images
  for (const name of entryNames) {
    if (totalDecompressed >= maxTotalBytes) break;
    const entry = zip.files[name];
    if (!entry || entry.dir || name === 'word/document.xml') continue;
    const lower = name.toLowerCase();

    if (
      (lower.endsWith('.xml') || lower.endsWith('.txt') || lower.endsWith('.html')) &&
      !lower.includes('rels') &&
      !lower.includes('styles') &&
      !lower.includes('theme') &&
      !lower.includes('fonttable') &&
      !lower.includes('settings') &&
      !lower.includes('content_types')
    ) {
      const content = await entry.async('string');
      totalDecompressed += content.length;
      if (totalDecompressed > maxTotalBytes) break;
      const cleaned = stripXmlAndHtml(content);
      if (cleaned.length > 20) {
        textParts.push(cleaned);
      }
    } else if (
      images.length < 4 &&
      (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp'))
    ) {
      const imgBuf = await entry.async('nodebuffer');
      totalDecompressed += imgBuf.length;
      if (totalDecompressed > maxTotalBytes) break;
      // Ignore tiny icons/thumbnails (< 4KB)
      if (imgBuf.length >= 4096 && imgBuf.length <= 5 * 1024 * 1024) {
        const mimeType = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
        images.push({ mimeType, data: imgBuf.toString('base64') });
      }
    }
  }

  return {
    text: textParts.join('\n\n').slice(0, 58000),
    images,
  };
}

function buildChapterContext(chapters: GenerateExamChapterInput[]): {
  contextText: string;
  hasUploadedSources: boolean;
} {
  const maxContextChars = 44000;
  const perChapterBudget = Math.floor(maxContextChars / Math.max(1, chapters.length));
  let hasUploadedSources = false;

  const blocks = chapters.map((ch) => {
    const label = `${ch.code} — ${ch.name}`;
    if (!ch.materials || ch.materials.length === 0) {
      return `### Chapter: ${label}\n[No uploaded source material — generate rigorous curriculum-standard academic questions for this subject and chapter.]`;
    }
    hasUploadedSources = true;
    const combined = ch.materials
      .map((m) => `Source "${m.title}":\n${m.extractedText}`)
      .join('\n\n')
      .slice(0, perChapterBudget);
    return `### Chapter: ${label}\n${combined}`;
  });

  return { contextText: blocks.join('\n\n'), hasUploadedSources };
}

function getTypePromptInstructions(
  examType: ExamMode,
  questionCount: number,
  language: 'bn' | 'en' | 'auto',
): string {
  const trueFalseOptions = language === 'en' ? '["True", "False"]' : '["সত্য", "মিথ্যা"]';

  if (examType === 'mcq') {
    return `Generate ${questionCount} Multiple Choice Questions (questionType: "mcq").
Each question MUST have:
- Exactly 4 plausible, distinct choices in "options".
- "correctAnswer" matching ONE of the 4 strings in "options" EXACTLY.
- "maxMarks": 1
- "rubric": ""
- "explanation": Clear 2-3 sentence rationale explaining why the correct answer is right.`;
  }
  if (examType === 'true_false') {
    return `Generate ${questionCount} True/False conceptual verification statements (questionType: "true_false").
Each question MUST have:
- A clear, unambiguous academic statement in "questionText".
- "options": ${trueFalseOptions} (or matching the source language if language is auto).
- "correctAnswer": MUST match one of the two strings in "options" EXACTLY.
- "maxMarks": 1
- "rubric": ""
- "explanation": Clear 2-3 sentence explanation proving why the statement is true or false.`;
  }
  if (examType === 'written') {
    return `Generate ${questionCount} Written Exam Questions (questionType: "written") mixing conceptual explanation, derivation/problem-solving, and analytical short-essay prompts.
Each question MUST have:
- "options": [] (empty array)
- "correctAnswer": A thorough, well-structured model answer.
- "rubric": Explicit grading criteria listing 3-4 key concepts/steps required for full marks.
- "maxMarks": 5
- "explanation": Study takeaway highlighting common student pitfalls on this question.`;
  }
  if (examType === 'oral') {
    return `Generate ${questionCount} Oral Viva Questions (questionType: "oral") specifically designed to be answered aloud in 30–60 seconds via speech.
Each question MUST have:
- Clear spoken-style academic question (ask the student to explain a concept, compare two ideas, state and justify a law, or walk through a mechanism aloud).
- "options": [] (empty array)
- "correctAnswer": A crisp, natural model spoken explanation (3-5 sentences).
- "rubric": 3 key conceptual points the student should mention aloud for full marks.
- "maxMarks": 5
- "explanation": Concise viva tip on how to explain this concept clearly.`;
  }

  return `Generate ${questionCount} Mixed Rapid-Fire Quiz Questions mixing "mcq" (~50%, maxMarks: 1), "true_false" (~25%, maxMarks: 1), and "short_answer" (~25%, maxMarks: 2, answerable in 1-2 crisp sentences).
For "mcq": exactly 4 options, correctAnswer matches one option verbatim.
For "true_false": 2 options (${trueFalseOptions}), correctAnswer matches one option verbatim.
For "short_answer": options is [], correctAnswer is a concise 1-2 sentence model answer, rubric lists the essential keyword/concept.`;
}

function normalizeQuestion(
  q: {
    questionType?: string;
    chapterLabel?: string;
    questionText?: string;
    options?: string[];
    correctAnswer?: string;
    rubric?: string;
    explanation?: string;
    maxMarks?: number;
  },
  idx: number,
  examType: ExamMode,
  language: 'bn' | 'en' | 'auto',
  fallbackChapterLabel: string,
  difficultyTag?: CoreDifficulty,
  writtenMeta?: {
    setNumber: number;
    setPosition: WrittenSetPosition;
    writtenCategory: WrittenCategory;
  },
) {
  const validTypes: QType[] = ['mcq', 'true_false', 'written', 'short_answer', 'oral'];
  const qType: QType = validTypes.includes(q.questionType as QType)
    ? (q.questionType as QType)
    : examType === 'quiz'
      ? 'mcq'
      : examType;

  let options = Array.isArray(q.options)
    ? q.options.map((o) => clampString(o, 300)).filter(Boolean).slice(0, 6)
    : [];
  let correctAnswer = clampString(q.correctAnswer, 3500);

  if (qType === 'true_false' && options.length !== 2) {
    options = language === 'en' ? ['True', 'False'] : ['সত্য', 'মিথ্যা'];
  }
  if ((qType === 'mcq' || qType === 'true_false') && options.length > 0 && !options.includes(correctAnswer)) {
    const matched = options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
    correctAnswer = matched || options[0];
  }
  if (qType === 'written' || qType === 'short_answer' || qType === 'oral') {
    options = [];
  }

  const defaultMarks =
    qType === 'written' || qType === 'oral' ? 5 : qType === 'short_answer' ? 2 : 1;
  const maxMarks =
    typeof q.maxMarks === 'number' && q.maxMarks > 0 && q.maxMarks <= 20
      ? q.maxMarks
      : defaultMarks;

  return {
    id: `q_${idx + 1}_${Date.now().toString(36)}`,
    questionType: qType,
    chapterLabel: clampString(q.chapterLabel || fallbackChapterLabel, 190),
    questionText: clampString(q.questionText, 1900),
    options,
    correctAnswer,
    rubric: clampString(q.rubric, 1200),
    explanation: clampString(q.explanation, 3500),
    maxMarks,
    difficultyLevel: difficultyTag,
    ...(writtenMeta
      ? {
          setNumber: writtenMeta.setNumber,
          setPosition: writtenMeta.setPosition,
          writtenCategory: writtenMeta.writtenCategory,
        }
      : {}),
  };
}

function stepDifficulty(
  current: CoreDifficulty,
  status: 'correct' | 'partial' | 'incorrect',
): CoreDifficulty {
  if (status === 'correct') {
    if (current === 'easy') return 'medium';
    return 'hard';
  }
  if (status === 'incorrect') {
    if (current === 'hard') return 'medium';
    return 'easy';
  }
  return current;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Extract structured study content from PDF, image, or text source material
  app.post('/api/extract-material', async (req: Request, res: Response) => {
    try {
      const body = req.body as ExtractMaterialBody;
      const fileName = clampString(body.fileName, 180);
      const mimeType = clampString(body.mimeType, 100);
      const subjectName = clampString(body.subjectName, 120);
      const chapterName = clampString(body.chapterName, 160);
      const chapterCode = clampString(body.chapterCode, 32);

      const lowerName = fileName.toLowerCase();
      const isDocxOrSdocx =
        lowerName.endsWith('.docx') ||
        lowerName.endsWith('.sdocx') ||
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        mimeType === 'application/x-sdocx' ||
        mimeType === 'application/zip';
      const isHtmlOrRtfOrCsv =
        lowerName.endsWith('.html') ||
        lowerName.endsWith('.htm') ||
        lowerName.endsWith('.rtf') ||
        lowerName.endsWith('.csv') ||
        mimeType === 'text/html' ||
        mimeType === 'application/rtf' ||
        mimeType === 'text/rtf' ||
        mimeType === 'text/csv';

      const allowedMimes = [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'text/plain',
        'text/markdown',
      ];

      if (
        !body.rawText &&
        (!body.base64Data || (!allowedMimes.includes(mimeType) && !isDocxOrSdocx && !isHtmlOrRtfOrCsv))
      ) {
        res.status(400).json({
          error:
            'Unsupported file format. Please upload a PDF, Samsung Notes (.sdocx / PDF / Image), Word (.docx), Image (PNG/JPG/WebP), or Text/Markdown/HTML note.',
        });
        return;
      }

      const ai = getGeminiClient();

      // Handle Samsung Notes (.sdocx) & Word (.docx) archives safely in memory
      if (!body.rawText && body.base64Data && isDocxOrSdocx) {
        const extractedArchive = await extractFromOfficeOrSamsungArchive(body.base64Data);
        if (extractedArchive.images.length > 0) {
          // Multimodal extraction combining embedded handwritten/diagram images + any XML text from Samsung Notes / Word
          const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> =
            extractedArchive.images.map((img) => ({
              inlineData: { mimeType: img.mimeType, data: img.data },
            }));
          parts.push({
            text: `You are an academic study-material digitizer reading an imported note document from Samsung Notes / Word.
Subject: ${subjectName}
Chapter: ${chapterCode} — ${chapterName}
Original file: ${fileName}
${extractedArchive.text ? `\nExtracted document text:\n${extractedArchive.text.slice(0, 18000)}\n` : ''}
Read all attached note pages/handwriting images and any extracted text above. Preserve Bengali, English, formulas, definitions, and diagrams accurately.
Return strict JSON with "title" (max 150 chars), "summary" (2-4 sentences), and "extractedText" (complete structured study text).`,
          });

          const response = await withRetry(() =>
            ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: { parts },
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    extractedText: { type: Type.STRING },
                  },
                  required: ['title', 'summary', 'extractedText'],
                },
              },
            }),
          );

          const parsed = JSON.parse((response.text ?? '{}').trim()) as {
            title?: string;
            summary?: string;
            extractedText?: string;
          };
          const combinedText = clampString(
            parsed.extractedText || extractedArchive.text,
            58000,
          );
          if (!combinedText) {
            res.status(422).json({
              error:
                'Could not extract readable text from this Samsung Notes / Word file. In Samsung Notes, try Share → Save as PDF or Image for best accuracy.',
            });
            return;
          }
          res.json({
            title: clampString(
              parsed.title || fileName.replace(/\.[^/.]+$/, '') || 'Imported Note',
              175,
            ),
            summary: clampString(parsed.summary || combinedText.slice(0, 300), 1400),
            extractedText: combinedText,
          });
          return;
        }

        if (!extractedArchive.text) {
          res.status(422).json({
            error:
              'This .sdocx file uses proprietary handwritten strokes without plain text or preview images. In Samsung Notes, tap Share → PDF file or Image file and share directly to Prostuti.',
          });
          return;
        }

        const safeArchiveText = extractedArchive.text.slice(0, 58000);
        const summaryResp = await withRetry(() =>
          ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: `Summarize the following imported note for "${subjectName} — ${chapterCode} ${chapterName}" in 2-4 crisp sentences in the same language as the source text.\n\nCONTENT:\n${safeArchiveText.slice(0, 12000)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        );

        res.json({
          title: clampString(
            fileName.replace(/\.[^/.]+$/, '') || `${chapterCode} Imported Note`,
            175,
          ),
          summary: clampString(summaryResp.text || safeArchiveText.slice(0, 300), 1400),
          extractedText: safeArchiveText,
        });
        return;
      }

      if (
        body.rawText ||
        mimeType === 'text/plain' ||
        mimeType === 'text/markdown' ||
        isHtmlOrRtfOrCsv
      ) {
        let textContent = body.rawText
          ? body.rawText.trim()
          : Buffer.from(body.base64Data || '', 'base64').toString('utf-8').trim();

        if (!body.rawText) {
          if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || mimeType === 'text/html') {
            textContent = stripXmlAndHtml(textContent);
          } else if (lowerName.endsWith('.rtf') || mimeType === 'application/rtf' || mimeType === 'text/rtf') {
            textContent = stripRtf(textContent);
          }
        }

        if (!textContent) {
          res.status(400).json({ error: 'The uploaded text file is empty.' });
          return;
        }

        const safeText = textContent.slice(0, 58000);
        const summaryPrompt = `Summarize the following study material for "${subjectName} — ${chapterCode} ${chapterName}" in 2-4 crisp sentences in the same language as the source text. Highlight key concepts covered.\n\nCONTENT:\n${safeText.slice(0, 12000)}`;

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: summaryPrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        );

        res.json({
          title: clampString(
            fileName.replace(/\.[^/.]+$/, '') || `${chapterCode} Study Note`,
            175,
          ),
          summary: clampString(response.text || safeText.slice(0, 300), 1400),
          extractedText: safeText,
        });
        return;
      }

      const extractionPrompt = `You are an academic study-material digitizer for a student preparing for exams.
Subject: ${subjectName}
Chapter: ${chapterCode} — ${chapterName}
Original file: ${fileName}

Carefully read EVERY page/section of the attached document or image and extract all study content accurately in the document's original language (preserve Bengali, English, mathematical formulas, definitions, laws, dates, tables, and key examples). Do NOT invent content that is not in the file.
Return strict JSON with:
- "title": A clean, concise title for this source material (max 150 chars).
- "summary": A concise 2-4 sentence overview of what topics/concepts this source covers (max 1000 chars).
- "extractedText": Comprehensive, well-structured plain-text transcription of all study facts, definitions, formulas, and explanations from the file so future exam questions can be accurately generated from it.`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: body.base64Data || '',
                },
              },
              { text: extractionPrompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                extractedText: { type: Type.STRING },
              },
              required: ['title', 'summary', 'extractedText'],
            },
          },
        }),
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        summary?: string;
        extractedText?: string;
      };

      const extractedText = clampString(parsed.extractedText, 58000);
      if (!extractedText) {
        res.status(422).json({
          error:
            'Could not extract readable study text from this file. Please try a clearer PDF or image.',
        });
        return;
      }

      res.json({
        title: clampString(
          parsed.title || fileName.replace(/\.[^/.]+$/, '') || 'Uploaded Source',
          175,
        ),
        summary: clampString(parsed.summary || extractedText.slice(0, 300), 1400),
        extractedText,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process material.';
      console.error('[/api/extract-material] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 2. Speech-to-Text Audio Transcription for Oral / Viva Exams via gemini-3.5-transcribe
  app.post('/api/transcribe-audio', async (req: Request, res: Response) => {
    try {
      const body = req.body as TranscribeAudioBody;
      const base64Audio = typeof body.base64Audio === 'string' ? body.base64Audio.trim() : '';
      const rawMime = clampString(body.mimeType, 80) || 'audio/webm';
      // Strip codec suffixes like "audio/webm;codecs=opus" -> "audio/webm"
      const mimeType = rawMime.split(';')[0].trim() || 'audio/webm';

      if (!base64Audio) {
        res.status(400).json({ error: 'No audio recording was provided.' });
        return;
      }

      const langHint =
        body.language === 'bn'
          ? 'The speaker is primarily answering an academic oral exam question in Bengali (বাংলা), possibly mixing English technical terms. Transcribe accurately verbatim without adding commentary.'
          : body.language === 'en'
            ? 'The speaker is answering an academic oral exam question in English. Transcribe accurately verbatim without adding commentary.'
            : 'The speaker is answering an academic oral exam question in Bengali or English. Transcribe accurately verbatim in the spoken language without adding commentary.';

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              { text: langHint },
            ],
          },
        }),
      );

      const transcript = clampString(response.text, 3900);
      if (!transcript) {
        res.status(422).json({
          error: 'Could not hear clear speech in the recording. Please speak clearly and try again.',
        });
        return;
      }

      res.json({ transcript });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to transcribe audio.';
      console.error('[/api/transcribe-audio] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 3. Generate Exam Questions (MCQ 50-60, Quiz 30-50, Written Sets x 3 structured Qs, True/False, Oral)
  app.post('/api/generate-exam', async (req: Request, res: Response) => {
    try {
      const body = req.body as GenerateExamBody;
      const subjectName = clampString(body.subjectName, 120);
      const subjectCode = clampString(body.subjectCode, 32);
      const examType = body.examType;
      const difficulty = body.difficulty || 'medium';
      const effectiveDifficulty: CoreDifficulty =
        difficulty === 'adaptive' ? body.startingDifficulty || 'medium' : difficulty;
      const language = body.language || 'bn';

      if (!subjectName || !Array.isArray(body.chapters) || body.chapters.length === 0) {
        res.status(400).json({ error: 'Please select a subject and at least one chapter.' });
        return;
      }

      if (!['mcq', 'true_false', 'written', 'quiz', 'oral'].includes(examType)) {
        res.status(400).json({ error: 'Invalid exam type.' });
        return;
      }

      const { contextText, hasUploadedSources } = buildChapterContext(body.chapters);
      const fallbackChapterLabel = `${body.chapters[0].code} — ${body.chapters[0].name}`;
      const ai = getGeminiClient();

      const languageInstruction =
        language === 'bn'
          ? 'Write ALL questions, options, answers, rubrics, and explanations in clear, natural academic Bengali (বাংলা). Keep universal scientific/math symbols and units as standard notation.'
          : language === 'en'
            ? 'Write ALL questions, options, answers, rubrics, and explanations in clear academic English.'
            : 'Match the primary language of the uploaded source materials (defaulting to Bengali if the chapter titles are in Bengali, or English otherwise).';

      // --- SPECIAL STRUCTURED WRITTEN SETS GENERATOR (N sets × 3 questions per set) ---
      if (examType === 'written') {
        const setCount = Math.min(
          Math.max(
            Number(body.writtenSetCount) || Math.round((Number(body.questionCount) || 6) / 3) || 2,
            1,
          ),
          5,
        );

        // Adaptive written mode starts with Set 1 Question (a): Definition/Derivation/Explanation
        if (difficulty === 'adaptive') {
          const singlePrompt = `You are a senior academic examiner creating Question 1(a) of Set 1 for a Written Exam.
Subject: ${subjectName}${subjectCode ? ` (${subjectCode})` : ''}
Difficulty: ${effectiveDifficulty.toUpperCase()}
${languageInstruction}
${hasUploadedSources ? 'Ground the question directly in the uploaded source materials below.' : 'Generate a curriculum-standard academic question.'}

MANDATORY REQUIREMENT:
- This is Question 1(a) of Set 1: it MUST be a combination of **Definition, Derivation, and/or Conceptual Explanation** (সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যা).
- "questionType": "written", "options": [], "maxMarks": 5.
- Provide a thorough model answer in "correctAnswer", explicit grading rubric in "rubric", and study takeaway in "explanation".

SELECTED CHAPTERS & SOURCE MATERIALS:
${contextText}`;

          const singleResp = await withRetry(() =>
            ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: singlePrompt,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    chapterLabel: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    correctAnswer: { type: Type.STRING },
                    rubric: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    maxMarks: { type: Type.NUMBER },
                  },
                  required: [
                    'chapterLabel',
                    'questionText',
                    'correctAnswer',
                    'rubric',
                    'explanation',
                    'maxMarks',
                  ],
                },
              },
            }),
          );

          const parsedSingle = JSON.parse((singleResp.text ?? '{}').trim()) as {
            chapterLabel?: string;
            questionText?: string;
            correctAnswer?: string;
            rubric?: string;
            explanation?: string;
            maxMarks?: number;
          };

          const firstQ = normalizeQuestion(
            { ...parsedSingle, questionType: 'written', options: [] },
            0,
            'written',
            language,
            fallbackChapterLabel,
            effectiveDifficulty,
            {
              setNumber: 1,
              setPosition: 'a',
              writtenCategory: 'definition_derivation_explanation',
            },
          );
          res.json({
            questions: [firstQ],
            startingDifficulty: effectiveDifficulty,
            writtenSetCount: setCount,
          });
          return;
        }

        // Fixed Written Exam: generate `setCount` structured sets in parallel chunks of up to 2 sets
        const setGroups: number[][] = [];
        for (let s = 1; s <= setCount; s += 2) {
          setGroups.push(s + 1 <= setCount ? [s, s + 1] : [s]);
        }

        const writtenSubQuestionSchema = {
          type: Type.OBJECT,
          properties: {
            chapterLabel: { type: Type.STRING },
            questionText: { type: Type.STRING },
            correctAnswer: { type: Type.STRING },
            rubric: { type: Type.STRING },
            explanation: { type: Type.STRING },
            maxMarks: { type: Type.NUMBER },
          },
          required: [
            'chapterLabel',
            'questionText',
            'correctAnswer',
            'rubric',
            'explanation',
            'maxMarks',
          ],
        };

        interface RawWrittenSubQ {
          chapterLabel?: string;
          questionText?: string;
          correctAnswer?: string;
          rubric?: string;
          explanation?: string;
          maxMarks?: number;
        }

        interface RawWrittenSet {
          setNumber: number;
          q1_defDerivExpl: RawWrittenSubQ;
          q2_defDerivExpl: RawWrittenSubQ;
          q3_mathProblem: RawWrittenSubQ;
        }

        const setBatchResults = await Promise.all(
          setGroups.map(async (groupNums, batchIdx) => {
            const groupLabel = groupNums.map((n) => `Set ${n}`).join(' and ');
            const prompt = `You are a senior university/board academic examiner designing a structured Written Exam paper.
Subject: ${subjectName}${subjectCode ? ` (${subjectCode})` : ''}
Difficulty: ${effectiveDifficulty.toUpperCase()}
${languageInstruction}
${hasUploadedSources ? 'IMPORTANT: Ground every set directly in the uploaded chapter source materials below.' : 'Generate rigorous curriculum-standard academic exam sets for the selected chapters.'}

Generate EXACTLY ${groupNums.length} distinct Written Question Set(s) for: ${groupLabel} (out of ${setCount} total sets in this exam; focus on unique sub-topics for batch #${batchIdx + 1} so sets do not overlap).

STRICT STRUCTURE FOR EVERY SINGLE SET (EXACTLY 3 QUESTIONS PER SET):
1. "q1_defDerivExpl" (Part a / ক — Definition, Derivation & Explanation, maxMarks: 4 or 5):
   - Combine clear **Definition** with **Conceptual Explanation** or **Formula/Law Derivation** (সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যা).
2. "q2_defDerivExpl" (Part b / খ — Definition, Derivation & Explanation, maxMarks: 5):
   - Deep **Derivation, Proof, Mechanism, or Analytical Explanation** (প্রতিপাদন ও বিস্তারিত ব্যাখ্যা) distinct from Part a.
3. "q3_mathProblem" (Part c / গ — Mathematical / Numerical Problem, maxMarks: 6):
   - A concrete **Mathematical / Numerical / Quantitative Problem** (গাণিতিক সমস্যা) with explicit numerical values/data to calculate, solve, or prove quantitatively.
   - If the subject is humanities/non-math, craft a quantitative data-analysis, statistical, logical calculation, or formula-based applied problem relevant to the chapter.
   - "correctAnswer" MUST show the full step-by-step mathematical working, formula used, substitutions, and final answer with units.

For every sub-question:
- Set "chapterLabel" to the exact chapter label ("CODE — Name").
- Provide a thorough model answer in "correctAnswer", explicit 3-4 point grading criteria in "rubric", and common-mistake takeaway in "explanation".

SELECTED CHAPTERS & SOURCE MATERIALS:
${contextText}`;

            const resp = await withRetry(() =>
              ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: prompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      sets: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            setNumber: { type: Type.INTEGER },
                            q1_defDerivExpl: writtenSubQuestionSchema,
                            q2_defDerivExpl: writtenSubQuestionSchema,
                            q3_mathProblem: writtenSubQuestionSchema,
                          },
                          required: [
                            'setNumber',
                            'q1_defDerivExpl',
                            'q2_defDerivExpl',
                            'q3_mathProblem',
                          ],
                        },
                      },
                    },
                    required: ['sets'],
                  },
                },
              }),
            );

            const parsed = JSON.parse((resp.text ?? '{}').trim()) as {
              sets?: RawWrittenSet[];
            };
            const returnedSets = Array.isArray(parsed.sets) ? parsed.sets : [];
            return groupNums
              .map((targetSetNum, localIdx) => {
                const rawSet = returnedSets[localIdx];
                if (!rawSet) return null;
                return { ...rawSet, setNumber: targetSetNum };
              })
              .filter((s): s is RawWrittenSet => Boolean(s));
          }),
        );

        const allSets = setBatchResults.flat().sort((a, b) => a.setNumber - b.setNumber);
        if (allSets.length === 0) {
          res
            .status(502)
            .json({ error: 'The model did not return any written sets. Please try again.' });
          return;
        }

        const flattenedQuestions: ReturnType<typeof normalizeQuestion>[] = [];
        for (const setItem of allSets) {
          const sNum = setItem.setNumber;
          flattenedQuestions.push(
            normalizeQuestion(
              { ...setItem.q1_defDerivExpl, questionType: 'written', options: [] },
              flattenedQuestions.length,
              'written',
              language,
              fallbackChapterLabel,
              effectiveDifficulty,
              {
                setNumber: sNum,
                setPosition: 'a',
                writtenCategory: 'definition_derivation_explanation',
              },
            ),
            normalizeQuestion(
              { ...setItem.q2_defDerivExpl, questionType: 'written', options: [] },
              flattenedQuestions.length + 1,
              'written',
              language,
              fallbackChapterLabel,
              effectiveDifficulty,
              {
                setNumber: sNum,
                setPosition: 'b',
                writtenCategory: 'definition_derivation_explanation',
              },
            ),
            normalizeQuestion(
              { ...setItem.q3_mathProblem, questionType: 'written', options: [] },
              flattenedQuestions.length + 2,
              'written',
              language,
              fallbackChapterLabel,
              effectiveDifficulty,
              {
                setNumber: sNum,
                setPosition: 'c',
                writtenCategory: 'math_problem',
              },
            ),
          );
        }

        res.json({
          questions: flattenedQuestions,
          startingDifficulty: effectiveDifficulty,
          writtenSetCount: allSets.length,
        });
        return;
      }

      // --- MCQ (up to 60), QUIZ (up to 50), TRUE/FALSE, ORAL ---
      const maxAllowed = examType === 'mcq' ? 60 : examType === 'quiz' ? 50 : 30;
      const requestedCount = Math.min(Math.max(Number(body.questionCount) || 10, 1), maxAllowed);
      // In adaptive mode, generate Question 1 first so every subsequent question adapts to the user's real answer
      const countToGenerate = difficulty === 'adaptive' ? 1 : requestedCount;

      const questionArraySchema = {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionType: {
                  type: Type.STRING,
                  enum: ['mcq', 'true_false', 'written', 'short_answer', 'oral'],
                },
                chapterLabel: { type: Type.STRING },
                questionText: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctAnswer: { type: Type.STRING },
                rubric: { type: Type.STRING },
                explanation: { type: Type.STRING },
                maxMarks: { type: Type.NUMBER },
              },
              required: [
                'questionType',
                'chapterLabel',
                'questionText',
                'options',
                'correctAnswer',
                'rubric',
                'explanation',
                'maxMarks',
              ],
            },
          },
        },
        required: ['questions'],
      };

      const batchAngles = [
        'Focus on core definitions, terminology, fundamental laws, and foundational recall across the chapters.',
        'Focus on conceptual understanding, cause-and-effect relationships, mechanisms, and practical real-world applications.',
        'Focus on comparisons, distinctions, exceptions, edge cases, diagrams/processes, and analytical reasoning.',
        'Focus on quantitative/formula relationships, multi-step synthesis, problem-solving scenarios, and deeper critical evaluation.',
      ];

      // Split large exams (e.g., 30-50 Quiz or 50-60 MCQ) into parallel chunks of ~15 questions for speed & zero truncation
      const maxChunkSize = 15;
      const numChunks = Math.max(1, Math.ceil(countToGenerate / maxChunkSize));
      const chunkCounts: number[] = [];
      let remaining = countToGenerate;
      for (let c = 0; c < numChunks; c++) {
        const chunksLeft = numChunks - c;
        const base = Math.ceil(remaining / chunksLeft);
        // Add +1 buffer per chunk on large sets so deduplication still meets the exact target count
        const askCount = numChunks > 1 ? Math.min(18, base + 1) : base;
        chunkCounts.push(askCount);
        remaining -= base;
      }

      const chunkResults = await Promise.all(
        chunkCounts.map(async (batchCount, chunkIdx) => {
          const typeInstructions = getTypePromptInstructions(examType, batchCount, language);
          const angleNote =
            numChunks > 1
              ? `\nBATCH ${chunkIdx + 1} OF ${numChunks}: ${batchAngles[chunkIdx % batchAngles.length]} Ensure all ${batchCount} questions in this batch are unique and cover distinct facts/concepts so they do not overlap with other batches.`
              : '';
          const conciseNote =
            countToGenerate >= 30
              ? '\nKeep explanations crisp (1-2 sharp sentences) so all questions are generated accurately and completely.'
              : '';

          const prompt = `You are a senior academic examiner designing a rigorous practice exam.
Subject: ${subjectName}${subjectCode ? ` (${subjectCode})` : ''}
Difficulty level for these question(s): ${effectiveDifficulty.toUpperCase()} (easy = foundational recall & direct application; medium = conceptual understanding & multi-step reasoning; hard = deep synthesis, edge cases, and complex analysis).
${languageInstruction}
${hasUploadedSources ? 'IMPORTANT: Ground your questions directly in the uploaded chapter source materials below so every question tests what the student actually uploaded.' : 'Generate well-structured, accurate curriculum exam questions for the specified subject and chapters.'}${angleNote}${conciseNote}

${typeInstructions}

Distribute questions across the selected chapters and set "chapterLabel" to the exact chapter label ("CODE — Name") each question tests.

SELECTED CHAPTERS & SOURCE MATERIALS:
${contextText}`;

          const response = await withRetry(() =>
            ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: prompt,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: questionArraySchema,
              },
            }),
          );

          const parsed = JSON.parse((response.text ?? '{}').trim()) as {
            questions?: Array<{
              questionType: string;
              chapterLabel: string;
              questionText: string;
              options: string[];
              correctAnswer: string;
              rubric: string;
              explanation: string;
              maxMarks: number;
            }>;
          };
          return Array.isArray(parsed.questions) ? parsed.questions : [];
        }),
      );

      // Merge & deduplicate across chunks
      const seenTexts = new Set<string>();
      const mergedRaw: Array<{
        questionType: string;
        chapterLabel: string;
        questionText: string;
        options: string[];
        correctAnswer: string;
        rubric: string;
        explanation: string;
        maxMarks: number;
      }> = [];

      for (const list of chunkResults) {
        for (const item of list) {
          const normKey = (item.questionText || '').trim().toLowerCase().replace(/\s+/g, ' ');
          if (!normKey || seenTexts.has(normKey)) continue;
          seenTexts.add(normKey);
          mergedRaw.push(item);
        }
      }

      if (mergedRaw.length === 0) {
        res.status(502).json({ error: 'The model did not return any questions. Please try again.' });
        return;
      }

      const normalized = mergedRaw
        .slice(0, countToGenerate)
        .map((q, idx) =>
          normalizeQuestion(
            q,
            idx,
            examType,
            language,
            fallbackChapterLabel,
            effectiveDifficulty,
          ),
        );

      res.json({ questions: normalized, startingDifficulty: effectiveDifficulty });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate exam.';
      console.error('[/api/generate-exam] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 4. Adaptive Exam Step: Evaluate current answer immediately -> compute next difficulty -> generate next tailored question
  app.post('/api/next-adaptive-question', async (req: Request, res: Response) => {
    try {
      const body = req.body as NextAdaptiveBody;
      const q = body.currentQuestion;
      const language = body.language || 'bn';
      const subjectName = clampString(body.subjectName, 120);
      const currentDifficulty: CoreDifficulty = ['easy', 'medium', 'hard'].includes(
        body.currentDifficulty,
      )
        ? body.currentDifficulty
        : 'medium';

      if (!q || !subjectName) {
        res.status(400).json({ error: 'Missing question or subject context.' });
        return;
      }

      const ai = getGeminiClient();
      const cleanUser = clampString(q.userAnswer, 3900);
      const cleanCorrect = clampString(q.correctAnswer, 3900);
      const maxMarks = typeof q.maxMarks === 'number' && q.maxMarks > 0 ? q.maxMarks : 1;

      let earnedMarks = 0;
      let status: 'correct' | 'partial' | 'incorrect' = 'incorrect';
      let feedback = '';

      if (q.questionType === 'mcq' || q.questionType === 'true_false') {
        const isRight =
          cleanUser !== '' && cleanUser.toLowerCase() === cleanCorrect.toLowerCase();
        earnedMarks = isRight ? maxMarks : 0;
        status = isRight ? 'correct' : 'incorrect';
        feedback = isRight
          ? language === 'en'
            ? `Correct! ${q.explanation}`
            : `সঠিক উত্তর! ${q.explanation}`
          : cleanUser === ''
            ? language === 'en'
              ? `Unanswered. Correct answer: ${cleanCorrect}. ${q.explanation}`
              : `উত্তর দেওয়া হয়নি। সঠিক উত্তর: ${cleanCorrect}। ${q.explanation}`
            : language === 'en'
              ? `Incorrect (you chose "${cleanUser}"). Correct answer: "${cleanCorrect}". ${q.explanation}`
              : `ভুল উত্তর (আপনি "${cleanUser}" নির্বাচন করেছেন)। সঠিক উত্তর: "${cleanCorrect}"। ${q.explanation}`;
      } else if (!cleanUser) {
        earnedMarks = 0;
        status = 'incorrect';
        feedback =
          language === 'en'
            ? `No answer was submitted. Review the model answer. ${q.explanation}`
            : `কোনো উত্তর জমা দেওয়া হয়নি। আদর্শ উত্তরটি দেখে নিন। ${q.explanation}`;
      } else {
        // AI Rubric grading for written / short_answer / oral
        const isOral = q.questionType === 'oral';
        const gradePrompt = `You are a fair academic examiner grading a student's ${isOral ? 'spoken oral viva transcript' : 'written answer'} for "${subjectName}".
${language === 'en' ? 'Write concise feedback (2-3 sentences) in English.' : 'Write concise feedback (2-3 sentences) in Bengali (বাংলা).'}
${isOral ? 'Note: The student spoke aloud via speech-to-text, so ignore minor punctuation or phonetic quirks and grade conceptual accuracy and completeness.' : ''}

Question: ${q.questionText}
Max Marks: ${maxMarks}
Model Answer: ${cleanCorrect}
Rubric: ${q.rubric || ''}
Student Answer: ${cleanUser}`;

        const gradeResp = await withRetry(() =>
          ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: gradePrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  earnedMarks: { type: Type.NUMBER },
                  status: {
                    type: Type.STRING,
                    enum: ['correct', 'partial', 'incorrect'],
                  },
                  feedback: { type: Type.STRING },
                },
                required: ['earnedMarks', 'status', 'feedback'],
              },
            },
          }),
        );

        const parsedGrade = JSON.parse((gradeResp.text ?? '{}').trim()) as {
          earnedMarks?: number;
          status?: 'correct' | 'partial' | 'incorrect';
          feedback?: string;
        };
        earnedMarks = Math.min(
          Math.max(Math.round((parsedGrade.earnedMarks ?? 0) * 10) / 10, 0),
          maxMarks,
        );
        status =
          parsedGrade.status && ['correct', 'partial', 'incorrect'].includes(parsedGrade.status)
            ? parsedGrade.status
            : earnedMarks >= 0.85 * maxMarks
              ? 'correct'
              : earnedMarks > 0
                ? 'partial'
                : 'incorrect';
        feedback = clampString(parsedGrade.feedback || q.explanation, 3800);
      }

      const evaluation = {
        id: q.id,
        questionType: q.questionType,
        chapterLabel: clampString(q.chapterLabel, 190),
        questionText: clampString(q.questionText, 1900),
        options: Array.isArray(q.options) ? q.options.slice(0, 6) : [],
        userAnswer: cleanUser,
        correctAnswer: cleanCorrect,
        explanation: clampString(q.explanation, 3800),
        feedback: clampString(feedback, 3800),
        maxMarks,
        earnedMarks,
        status,
        ...(typeof q.setNumber === 'number' ? { setNumber: q.setNumber } : {}),
        ...(q.setPosition ? { setPosition: q.setPosition } : {}),
        ...(q.writtenCategory ? { writtenCategory: q.writtenCategory } : {}),
      };

      const nextDifficulty = stepDifficulty(currentDifficulty, status);

      if (!body.needNextQuestion) {
        res.json({ evaluation, nextDifficulty, nextQuestion: null });
        return;
      }

      // Generate the next single question tailored to `nextDifficulty` avoiding duplicates
      const { contextText, hasUploadedSources } = buildChapterContext(body.chapters || []);
      const languageInstruction =
        language === 'bn'
          ? 'Write ALL fields in clear, natural academic Bengali (বাংলা).'
          : language === 'en'
            ? 'Write ALL fields in clear academic English.'
            : 'Match the primary language of the chapter source materials.';

      const nextIdx = body.nextQuestionIndex || 1;
      const writtenMeta =
        body.examType === 'written'
          ? (() => {
              const posIdx = nextIdx % 3;
              const setNumber = Math.floor(nextIdx / 3) + 1;
              const setPosition: WrittenSetPosition =
                posIdx === 0 ? 'a' : posIdx === 1 ? 'b' : 'c';
              const writtenCategory: WrittenCategory =
                posIdx === 2 ? 'math_problem' : 'definition_derivation_explanation';
              return { setNumber, setPosition, writtenCategory };
            })()
          : undefined;

      const typeInstructions =
        body.examType === 'written' && writtenMeta
          ? writtenMeta.writtenCategory === 'math_problem'
            ? `Generate 1 Written Mathematical / Numerical Problem (questionType: "written", Set ${writtenMeta.setNumber} Part ${writtenMeta.setPosition}, maxMarks: 6). It MUST be a concrete numerical/quantitative problem with explicit values and a step-by-step worked solution in "correctAnswer", rubric in "rubric", options: [].`
            : `Generate 1 Written Definition, Derivation & Explanation Question (questionType: "written", Set ${writtenMeta.setNumber} Part ${writtenMeta.setPosition}, maxMarks: 5). Combine Definition, Formula/Law Derivation, and Conceptual Explanation with a thorough model answer in "correctAnswer", rubric in "rubric", options: [].`
          : getTypePromptInstructions(body.examType, 1, language);

      const avoidList = (body.previousQuestionTexts || [])
        .slice(-15)
        .map((t, i) => `${i + 1}. ${t}`)
        .join('\n');

      const nextPrompt = `You are an adaptive academic examiner generating the NEXT single question based on student performance.
Subject: ${subjectName}${body.subjectCode ? ` (${body.subjectCode})` : ''}
Previous Question Result: ${status.toUpperCase()} (at ${currentDifficulty.toUpperCase()})
TARGET DIFFICULTY FOR THIS NEXT QUESTION: ${nextDifficulty.toUpperCase()}
- EASY: direct recall, fundamental definitions, single-step check.
- MEDIUM: conceptual application, comparison, two-step reasoning.
- HARD: deep synthesis, multi-step derivation, subtle misconception test, or analytical critique.
${languageInstruction}
${hasUploadedSources ? 'Ground the question directly in the uploaded source materials below.' : 'Generate an accurate curriculum-aligned question.'}

${typeInstructions}

DO NOT repeat or paraphrase any of these already-asked questions:
${avoidList || '(none)'}

CHAPTERS & MATERIALS:
${contextText}`;

      const nextResp = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: nextPrompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questionType: {
                  type: Type.STRING,
                  enum: ['mcq', 'true_false', 'written', 'short_answer', 'oral'],
                },
                chapterLabel: { type: Type.STRING },
                questionText: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctAnswer: { type: Type.STRING },
                rubric: { type: Type.STRING },
                explanation: { type: Type.STRING },
                maxMarks: { type: Type.NUMBER },
              },
              required: [
                'questionType',
                'chapterLabel',
                'questionText',
                'options',
                'correctAnswer',
                'rubric',
                'explanation',
                'maxMarks',
              ],
            },
          },
        }),
      );

      const rawNext = JSON.parse((nextResp.text ?? '{}').trim()) as {
        questionType?: string;
        chapterLabel?: string;
        questionText?: string;
        options?: string[];
        correctAnswer?: string;
        rubric?: string;
        explanation?: string;
        maxMarks?: number;
      };

      const fallbackLabel =
        body.chapters && body.chapters[0]
          ? `${body.chapters[0].code} — ${body.chapters[0].name}`
          : q.chapterLabel;

      const nextQuestion = normalizeQuestion(
        rawNext,
        nextIdx,
        body.examType,
        language,
        fallbackLabel,
        nextDifficulty,
        writtenMeta,
      );

      res.json({ evaluation, nextDifficulty, nextQuestion });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate next adaptive question.';
      console.error('[/api/next-adaptive-question] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 5. Evaluate submitted answers (instant deterministic grading for MCQ/TF + AI rubric grading for Written/Short/Oral)
  app.post('/api/evaluate-exam', async (req: Request, res: Response) => {
    try {
      const body = req.body as EvaluateExamBody;
      const subjectName = clampString(body.subjectName, 120);
      const language = body.language || 'bn';
      const questions = Array.isArray(body.questions) ? body.questions : [];

      if (questions.length === 0) {
        res.status(400).json({ error: 'No answers provided for evaluation.' });
        return;
      }

      interface EvaluatedItem {
        id: string;
        questionType: QType;
        chapterLabel: string;
        questionText: string;
        options: string[];
        userAnswer: string;
        correctAnswer: string;
        explanation: string;
        feedback: string;
        maxMarks: number;
        earnedMarks: number;
        status: 'correct' | 'partial' | 'incorrect';
        setNumber?: number;
        setPosition?: WrittenSetPosition;
        writtenCategory?: WrittenCategory;
      }

      const pickWrittenMeta = (q: EvaluateQuestionInput) => ({
        ...(typeof q.setNumber === 'number' ? { setNumber: q.setNumber } : {}),
        ...(q.setPosition ? { setPosition: q.setPosition } : {}),
        ...(q.writtenCategory ? { writtenCategory: q.writtenCategory } : {}),
      });

      const evaluatedMap = new Map<string, EvaluatedItem>();
      const subjectiveToGrade: EvaluateQuestionInput[] = [];

      for (const q of questions) {
        const cleanUser = clampString(q.userAnswer, 3900);
        const cleanCorrect = clampString(q.correctAnswer, 3900);
        const maxMarks = typeof q.maxMarks === 'number' && q.maxMarks > 0 ? q.maxMarks : 1;

        if (q.questionType === 'mcq' || q.questionType === 'true_false') {
          const isRight =
            cleanUser !== '' && cleanUser.toLowerCase() === cleanCorrect.toLowerCase();
          const feedbackText = isRight
            ? language === 'en'
              ? `Correct! ${q.explanation}`
              : `সঠিক উত্তর! ${q.explanation}`
            : cleanUser === ''
              ? language === 'en'
                ? `Unanswered. Correct answer: ${cleanCorrect}. ${q.explanation}`
                : `উত্তর দেওয়া হয়নি। সঠিক উত্তর: ${cleanCorrect}। ${q.explanation}`
              : language === 'en'
                ? `Incorrect (you chose "${cleanUser}"). Correct answer: "${cleanCorrect}". ${q.explanation}`
                : `ভুল উত্তর (আপনি "${cleanUser}" নির্বাচন করেছেন)। সঠিক উত্তর: "${cleanCorrect}"। ${q.explanation}`;

          evaluatedMap.set(q.id, {
            id: q.id,
            questionType: q.questionType,
            chapterLabel: clampString(q.chapterLabel, 190),
            questionText: clampString(q.questionText, 1900),
            options: Array.isArray(q.options) ? q.options.slice(0, 6) : [],
            userAnswer: cleanUser,
            correctAnswer: cleanCorrect,
            explanation: clampString(q.explanation, 3800),
            feedback: clampString(feedbackText, 3800),
            maxMarks,
            earnedMarks: isRight ? maxMarks : 0,
            status: isRight ? 'correct' : 'incorrect',
            ...pickWrittenMeta(q),
          });
        } else {
          if (!cleanUser) {
            const feedbackText =
              language === 'en'
                ? `No answer was submitted. Review the model answer carefully. ${q.explanation}`
                : `কোনো উত্তর জমা দেওয়া হয়নি। আদর্শ উত্তরটি ভালোভাবে অনুশীলন করুন। ${q.explanation}`;
            evaluatedMap.set(q.id, {
              id: q.id,
              questionType: q.questionType,
              chapterLabel: clampString(q.chapterLabel, 190),
              questionText: clampString(q.questionText, 1900),
              options: [],
              userAnswer: '',
              correctAnswer: cleanCorrect,
              explanation: clampString(q.explanation, 3800),
              feedback: clampString(feedbackText, 3800),
              maxMarks,
              earnedMarks: 0,
              status: 'incorrect',
              ...pickWrittenMeta(q),
            });
          } else {
            subjectiveToGrade.push(q);
          }
        }
      }

      const ai = getGeminiClient();
      const feedbackLang =
        language === 'en'
          ? 'Write all grading feedback and the overall diagnostic summary in clear, encouraging academic English.'
          : 'Write all grading feedback and the overall diagnostic summary in clear, encouraging academic Bengali (বাংলা).';

      let overallFeedback = '';

      if (subjectiveToGrade.length > 0) {
        // Chunk large subjective grading payloads (e.g., 5 written sets = 15 Qs, or 50-Q quiz short answers) in parallel batches of 8
        const gradeBatchSize = 8;
        const gradeBatches: EvaluateQuestionInput[][] = [];
        for (let i = 0; i < subjectiveToGrade.length; i += gradeBatchSize) {
          gradeBatches.push(subjectiveToGrade.slice(i, i + gradeBatchSize));
        }

        const batchResponses = await Promise.all(
          gradeBatches.map(async (batch) => {
            const hasOral = batch.some((q) => q.questionType === 'oral');
            const gradingPrompt = `You are a fair, thorough academic examiner grading a student's responses for "${subjectName}".
${feedbackLang}
${hasOral ? 'Note: For "oral" questions, the student answered aloud via speech-to-text. Be forgiving of minor transcription punctuation and focus strictly on conceptual understanding, key terminology, and clarity.' : ''}

For each question below:
- Compare the student's answer against the model answer and rubric.
- For mathematical problems ("math_problem"), check formula setup, intermediate steps, and numerical accuracy (award partial credit for correct method even if arithmetic slips).
- Award fair marks from 0 up to maxMarks (decimals like 0.5 allowed).
- Set status to:
  - "correct" if earnedMarks >= 0.85 * maxMarks
  - "partial" if earnedMarks > 0 && earnedMarks < 0.85 * maxMarks
  - "incorrect" if earnedMarks == 0
- Give specific, actionable feedback explaining what the student got right and what key points were missing.

Also provide "overallFeedback" (2-3 sentences) summarizing strengths and concrete next study steps.

QUESTIONS TO GRADE:
${JSON.stringify(
  batch.map((q) => ({
    id: q.id,
    questionType: q.questionType,
    writtenCategory: q.writtenCategory || '',
    questionText: q.questionText,
    maxMarks: q.maxMarks,
    modelAnswer: q.correctAnswer,
    rubric: q.rubric || '',
    studentAnswer: q.userAnswer,
  })),
  null,
  2,
)}`;

            const response = await withRetry(() =>
              ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: gradingPrompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      grades: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            id: { type: Type.STRING },
                            earnedMarks: { type: Type.NUMBER },
                            status: {
                              type: Type.STRING,
                              enum: ['correct', 'partial', 'incorrect'],
                            },
                            feedback: { type: Type.STRING },
                          },
                          required: ['id', 'earnedMarks', 'status', 'feedback'],
                        },
                      },
                      overallFeedback: { type: Type.STRING },
                    },
                    required: ['grades', 'overallFeedback'],
                  },
                },
              }),
            );

            return JSON.parse((response.text ?? '{}').trim()) as {
              grades?: Array<{
                id: string;
                earnedMarks: number;
                status: 'correct' | 'partial' | 'incorrect';
                feedback: string;
              }>;
              overallFeedback?: string;
            };
          }),
        );

        const gradeLookup = new Map<
          string,
          {
            id: string;
            earnedMarks: number;
            status: 'correct' | 'partial' | 'incorrect';
            feedback: string;
          }
        >();

        for (const parsed of batchResponses) {
          if (!overallFeedback && parsed.overallFeedback) {
            overallFeedback = clampString(parsed.overallFeedback, 2800);
          }
          for (const g of parsed.grades || []) {
            gradeLookup.set(g.id, g);
          }
        }

        for (const q of subjectiveToGrade) {
          const g = gradeLookup.get(q.id);
          const maxMarks = typeof q.maxMarks === 'number' && q.maxMarks > 0 ? q.maxMarks : 5;
          const earnedMarks = g
            ? Math.min(Math.max(Math.round(g.earnedMarks * 10) / 10, 0), maxMarks)
            : 0;
          const status: 'correct' | 'partial' | 'incorrect' =
            g && ['correct', 'partial', 'incorrect'].includes(g.status)
              ? g.status
              : earnedMarks >= 0.85 * maxMarks
                ? 'correct'
                : earnedMarks > 0
                  ? 'partial'
                  : 'incorrect';

          evaluatedMap.set(q.id, {
            id: q.id,
            questionType: q.questionType,
            chapterLabel: clampString(q.chapterLabel, 190),
            questionText: clampString(q.questionText, 1900),
            options: [],
            userAnswer: clampString(q.userAnswer, 3900),
            correctAnswer: clampString(q.correctAnswer, 3900),
            explanation: clampString(q.explanation, 3800),
            feedback: clampString(g?.feedback || q.explanation, 3800),
            maxMarks,
            earnedMarks,
            status,
            ...pickWrittenMeta(q),
          });
        }
      }

      const evaluatedQuestions = questions
        .map((q) => evaluatedMap.get(q.id))
        .filter((item): item is EvaluatedItem => Boolean(item));

      const earnedScore =
        Math.round(evaluatedQuestions.reduce((sum, item) => sum + item.earnedMarks, 0) * 10) / 10;
      const maxScore =
        Math.round(evaluatedQuestions.reduce((sum, item) => sum + item.maxMarks, 0) * 10) / 10;
      const percentage = maxScore > 0 ? Math.round((earnedScore / maxScore) * 100) : 0;

      if (!overallFeedback) {
        const missed = evaluatedQuestions.filter((q) => q.status !== 'correct');
        if (missed.length === 0) {
          overallFeedback =
            language === 'en'
              ? `Excellent work! You scored ${percentage}% (${earnedScore}/${maxScore}) with full accuracy across all selected chapters. Try Adaptive Difficulty or an Oral Viva exam next to push mastery further.`
              : `অসাধারণ ফলাফল! আপনি সব প্রশ্নের সঠিক উত্তর দিয়ে ${percentage}% (${earnedScore}/${maxScore}) স্কোর করেছেন। পরবর্তী ধাপে অ্যাডাপ্টিভ বা মৌখিক পরীক্ষা দিয়ে প্রস্তুতি আরও দৃঢ় করুন।`;
        } else {
          try {
            const missedChapters = Array.from(new Set(missed.map((m) => m.chapterLabel))).join(
              ', ',
            );
            const insightResp = await withRetry(() =>
              ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: `${feedbackLang}\nThe student scored ${earnedScore}/${maxScore} (${percentage}%) on a ${body.examType} exam in "${subjectName}". They missed ${missed.length} out of ${evaluatedQuestions.length} questions, mainly in chapters: ${missedChapters}. Missed topics:\n${missed
                  .slice(0, 6)
                  .map((m) => `- ${m.questionText}`)
                  .join('\n')}\nWrite a crisp 2-3 sentence diagnostic study recommendation pointing out exactly what to revise next.`,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              }),
            );
            overallFeedback = clampString(insightResp.text, 2800);
          } catch {
            overallFeedback =
              language === 'en'
                ? `You scored ${earnedScore}/${maxScore} (${percentage}%). Review the ${missed.length} saved mistake(s) in your Mistake Bank to strengthen weak areas.`
                : `আপনার স্কোর ${earnedScore}/${maxScore} (${percentage}%)। দুর্বল বিষয়গুলো ঝালাই করতে ভুল রিভিউ তালিকায় সংরক্ষিত ${missed.length}টি প্রশ্ন পুনরায় অনুশীলন করুন।`;
          }
        }
      }

      res.json({
        earnedScore,
        maxScore,
        percentage,
        overallFeedback,
        questions: evaluatedQuestions,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to evaluate exam.';
      console.error('[/api/evaluate-exam] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 6. Take Test with Gemini — Real-time single question generator with hint
  app.post('/api/gemini-live-test/question', async (req: Request, res: Response) => {
    try {
      const body = req.body as LiveTestQuestionBody;
      const subjectName = clampString(body.subjectName, 120);
      const subjectCode = clampString(body.subjectCode, 32);
      const language = body.language || 'bn';
      const style: LiveTestStyle = [
        'mixed',
        'mcq',
        'written',
        'true_false',
        'math_problem',
      ].includes(body.style)
        ? body.style
        : 'mixed';
      const difficulty: CoreDifficulty = ['easy', 'medium', 'hard'].includes(body.difficulty)
        ? body.difficulty
        : 'medium';

      if (!subjectName || !Array.isArray(body.chapters) || body.chapters.length === 0) {
        res.status(400).json({ error: 'Please select a subject and at least one chapter.' });
        return;
      }

      const { contextText, hasUploadedSources } = buildChapterContext(body.chapters);
      const fallbackLabel = `${body.chapters[0].code} — ${body.chapters[0].name}`;
      const questionIndex = typeof body.questionIndex === 'number' ? body.questionIndex : 0;

      const langInstruction =
        language === 'bn'
          ? 'Write ALL fields (questionText, options, correctAnswer, hint, rubric, explanation) in clear, natural academic Bengali (বাংলা). Keep scientific/math formulas in standard notation.'
          : language === 'en'
            ? 'Write ALL fields in clear, natural academic English.'
            : 'Match the primary language of the chapter source materials.';

      const tfOptions = language === 'en' ? '["True", "False"]' : '["সত্য", "মিথ্যা"]';
      const styleRule =
        style === 'mcq'
          ? 'Create 1 Multiple Choice Question (questionType: "mcq") with exactly 4 distinct options, correctAnswer matching one option verbatim, maxMarks: 1.'
          : style === 'true_false'
            ? `Create 1 True/False conceptual question (questionType: "true_false") with options ${tfOptions}, correctAnswer matching one option verbatim, maxMarks: 1.`
            : style === 'written'
              ? 'Create 1 concise Written conceptual/derivation question (questionType: "written"), options: [], maxMarks: 5, clear model answer in correctAnswer and key criteria in rubric.'
              : style === 'math_problem'
                ? 'Create 1 concrete Mathematical / Numerical Problem (questionType: "written"), options: [], maxMarks: 5, with explicit numerical values and full step-by-step worked solution in correctAnswer.'
                : `Create 1 engaging question rotating variety (index ${questionIndex}): pick between "mcq" (4 options, maxMarks: 1), "true_false" (${tfOptions}, maxMarks: 1), and "short_answer" (options: [], answerable in 2-4 crisp sentences, maxMarks: 3).`;

      const avoidList = (body.previousQuestionTexts || [])
        .slice(-20)
        .map((t, i) => `${i + 1}. ${t}`)
        .join('\n');

      const prompt = `You are Gemini acting as a live, interactive 1-on-1 exam coach conducting a real-time test.
Subject: ${subjectName}${subjectCode ? ` (${subjectCode})` : ''}
Target Difficulty: ${difficulty.toUpperCase()}
${langInstruction}
${hasUploadedSources ? 'IMPORTANT: Ground this question directly in the student\'s uploaded chapter and common subject source materials below.' : 'Create a rigorous curriculum-standard academic question for the selected chapters.'}

${styleRule}

Also include a helpful, non-spoiler "hint" (1 sentence nudging the student toward the right concept/formula without revealing the final answer).

DO NOT repeat or paraphrase any of these already-asked questions:
${avoidList || '(none yet)'}

CHAPTERS & STUDY SOURCES:
${contextText}`;

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questionType: {
                  type: Type.STRING,
                  enum: ['mcq', 'true_false', 'written', 'short_answer'],
                },
                chapterLabel: { type: Type.STRING },
                questionText: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctAnswer: { type: Type.STRING },
                hint: { type: Type.STRING },
                rubric: { type: Type.STRING },
                explanation: { type: Type.STRING },
                maxMarks: { type: Type.NUMBER },
              },
              required: [
                'questionType',
                'chapterLabel',
                'questionText',
                'options',
                'correctAnswer',
                'hint',
                'rubric',
                'explanation',
                'maxMarks',
              ],
            },
          },
        }),
      );

      const raw = JSON.parse((response.text ?? '{}').trim()) as {
        questionType?: string;
        chapterLabel?: string;
        questionText?: string;
        options?: string[];
        correctAnswer?: string;
        hint?: string;
        rubric?: string;
        explanation?: string;
        maxMarks?: number;
      };

      const fallbackMode: ExamMode =
        style === 'mcq'
          ? 'mcq'
          : style === 'true_false'
            ? 'true_false'
            : style === 'written' || style === 'math_problem'
              ? 'written'
              : 'quiz';

      const normalized = normalizeQuestion(
        raw,
        questionIndex,
        fallbackMode,
        language,
        fallbackLabel,
        difficulty,
      );

      res.json({
        question: {
          ...normalized,
          hint: clampString(raw.hint, 500),
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate live test question.';
      console.error('[/api/gemini-live-test/question] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 7. Take Test with Gemini — Real-time answer evaluation & instant coaching feedback
  app.post('/api/gemini-live-test/evaluate', async (req: Request, res: Response) => {
    try {
      const body = req.body as LiveTestEvaluateBody;
      const subjectName = clampString(body.subjectName, 120);
      const language = body.language || 'bn';
      const currentDifficulty: CoreDifficulty = ['easy', 'medium', 'hard'].includes(
        body.currentDifficulty,
      )
        ? body.currentDifficulty
        : 'medium';
      const q = body.question;

      if (!q || !subjectName) {
        res.status(400).json({ error: 'Missing question or subject data.' });
        return;
      }

      const cleanUser = clampString(q.userAnswer, 3900);
      const cleanCorrect = clampString(q.correctAnswer, 3900);
      const maxMarks = typeof q.maxMarks === 'number' && q.maxMarks > 0 ? q.maxMarks : 1;

      const ai = getGeminiClient();

      let earnedMarks = 0;
      let status: 'correct' | 'partial' | 'incorrect' = 'incorrect';
      let feedback = '';
      let keyTakeaway = '';

      if (q.questionType === 'mcq' || q.questionType === 'true_false') {
        const isRight =
          cleanUser !== '' && cleanUser.toLowerCase() === cleanCorrect.toLowerCase();
        earnedMarks = isRight ? maxMarks : 0;
        status = isRight ? 'correct' : 'incorrect';

        // Generate personalized real-time Gemini coaching note on why their choice was right/wrong
        try {
          const coachPrompt = `You are Gemini, a concise, supportive real-time exam tutor for "${subjectName}".
${language === 'en' ? 'Respond in crisp, encouraging English.' : 'Respond in crisp, encouraging Bengali (বাংলা).'}
Question: ${q.questionText}
Correct Answer: ${cleanCorrect}
Student Selected: ${cleanUser || '(Skipped / No Answer)'}
Result: ${isRight ? 'CORRECT' : 'INCORRECT'}
Base Explanation: ${q.explanation}

Return strict JSON with:
- "feedback": 2-3 sentences of instant personalized feedback addressing the student's exact choice (if wrong, explain briefly why their chosen option is a trap vs the right answer).
- "keyTakeaway": 1 crisp memory tip or rule to remember for the exam.`;

          const coachResp = await withRetry(() =>
            ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: coachPrompt,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    feedback: { type: Type.STRING },
                    keyTakeaway: { type: Type.STRING },
                  },
                  required: ['feedback', 'keyTakeaway'],
                },
              },
            }),
          );
          const parsed = JSON.parse((coachResp.text ?? '{}').trim()) as {
            feedback?: string;
            keyTakeaway?: string;
          };
          feedback = clampString(parsed.feedback || q.explanation, 3800);
          keyTakeaway = clampString(parsed.keyTakeaway || '', 600);
        } catch {
          feedback = isRight
            ? language === 'en'
              ? `Correct! ${q.explanation}`
              : `চমৎকার, সঠিক উত্তর! ${q.explanation}`
            : language === 'en'
              ? `Not quite. Correct answer: "${cleanCorrect}". ${q.explanation}`
              : `উত্তরটি সঠিক হয়নি। সঠিক উত্তর: "${cleanCorrect}"। ${q.explanation}`;
        }
      } else if (!cleanUser) {
        earnedMarks = 0;
        status = 'incorrect';
        feedback =
          language === 'en'
            ? `No answer submitted. Study the model answer below and try the next question.`
            : `কোনো উত্তর লেখা হয়নি। নিচের আদর্শ উত্তরটি দেখে নিন এবং পরবর্তী প্রশ্নে এগিয়ে যান।`;
        keyTakeaway = clampString(q.explanation, 600);
      } else {
        const gradePrompt = `You are Gemini acting as a real-time academic examiner & personal tutor for "${subjectName}".
${language === 'en' ? 'Respond in clear, encouraging academic English.' : 'Respond in clear, encouraging academic Bengali (বাংলা).'}

Grade the student's answer fairly against the model answer and rubric:
Question: ${q.questionText}
Max Marks: ${maxMarks}
Model Answer: ${cleanCorrect}
Rubric: ${q.rubric || ''}
Student Answer: ${cleanUser}

Return strict JSON with:
- "earnedMarks": fair score from 0 to ${maxMarks} (half-marks like 0.5 allowed).
- "status": "correct" (>= 85% marks), "partial" (> 0 and < 85%), or "incorrect" (0).
- "feedback": 2-4 sentences praising what was accurate and clearly pinpointing what was missing or needs correction.
- "keyTakeaway": 1 concise exam tip or formula to remember.`;

        const gradeResp = await withRetry(() =>
          ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: gradePrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  earnedMarks: { type: Type.NUMBER },
                  status: {
                    type: Type.STRING,
                    enum: ['correct', 'partial', 'incorrect'],
                  },
                  feedback: { type: Type.STRING },
                  keyTakeaway: { type: Type.STRING },
                },
                required: ['earnedMarks', 'status', 'feedback', 'keyTakeaway'],
              },
            },
          }),
        );

        const parsed = JSON.parse((gradeResp.text ?? '{}').trim()) as {
          earnedMarks?: number;
          status?: 'correct' | 'partial' | 'incorrect';
          feedback?: string;
          keyTakeaway?: string;
        };
        earnedMarks = Math.min(
          Math.max(Math.round((parsed.earnedMarks ?? 0) * 10) / 10, 0),
          maxMarks,
        );
        status =
          parsed.status && ['correct', 'partial', 'incorrect'].includes(parsed.status)
            ? parsed.status
            : earnedMarks >= 0.85 * maxMarks
              ? 'correct'
              : earnedMarks > 0
                ? 'partial'
                : 'incorrect';
        feedback = clampString(parsed.feedback || q.explanation, 3800);
        keyTakeaway = clampString(parsed.keyTakeaway || '', 600);
      }

      const nextDifficulty = stepDifficulty(currentDifficulty, status);

      res.json({
        evaluation: {
          id: q.id,
          questionType: q.questionType,
          chapterLabel: clampString(q.chapterLabel, 190),
          questionText: clampString(q.questionText, 1900),
          options: Array.isArray(q.options) ? q.options.slice(0, 6) : [],
          userAnswer: cleanUser,
          correctAnswer: cleanCorrect,
          explanation: clampString(q.explanation, 3800),
          feedback,
          maxMarks,
          earnedMarks,
          status,
        },
        keyTakeaway,
        nextDifficulty,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to evaluate answer in real time.';
      console.error('[/api/gemini-live-test/evaluate] error:', message);
      res.status(500).json({ error: message });
    }
  });

  // 8. Context-Grounded AI Study Chatbox (Real-Time SSE Streaming via Gemini)
  app.post('/api/gemini-chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as GeminiChatBody;
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      const sanitizedMessages = rawMessages
        .filter(
          (m): m is GeminiChatMessage =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'model') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0,
        )
        .slice(-16)
        .map((m) => ({
          role: m.role,
          text: clampString(m.text, 4000),
        }));

      if (sanitizedMessages.length === 0) {
        res.status(400).json({ error: 'Please type a question to send.' });
        return;
      }

      const subjectName = clampString(body.subjectName, 120);
      const subjectCode = clampString(body.subjectCode, 32);
      const scopeLabel = clampString(body.scopeLabel, 200);
      const uiLang = body.language === 'en' ? 'en' : 'bn';
      const chapters = Array.isArray(body.chapters) ? body.chapters.slice(0, 25) : [];

      const { contextText, hasUploadedSources } =
        chapters.length > 0
          ? buildChapterContext(chapters)
          : { contextText: '', hasUploadedSources: false };

      const systemInstruction = `You are a sharp, supportive academic study tutor inside the student's Exam Preparation Studio ("Prostuti").
Active Study Scope: ${scopeLabel || subjectName || 'All Subjects'}${subjectCode ? ` (${subjectCode})` : ''}

CORE INSTRUCTIONS:
1. Answer in the same language the student writes in (defaulting to ${uiLang === 'bn' ? 'clear, natural Bengali (বাংলা)' : 'clear English'} if ambiguous). Keep standard scientific/math symbols clean and readable.
2. ${
        hasUploadedSources
          ? 'STRICT GROUNDING: Prioritize the student\'s uploaded chapter materials and common subject sources provided below. Cite the relevant source title or chapter when explaining concepts, formulas, or facts from their notes. If the student asks something outside their uploaded notes, answer accurately using sound academic knowledge and politely mention that it goes beyond the uploaded notes.'
          : 'No files are uploaded yet for this scope — give accurate, structured, exam-oriented curriculum explanations tailored to the selected subject and chapter(s).'
      }
3. Keep explanations clear, structured with short headings or bullet points when helpful, and show step-by-step derivations/calculations for math or science problems.
4. Stay strictly focused on helping the student understand and prepare for exams.

${contextText ? `GROUNDED CHAPTERS & UPLOADED SOURCE MATERIALS:\n${contextText}` : ''}`;

      const ai = getGeminiClient();

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const contents = sanitizedMessages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      const stream = await ai.models.generateContentStream({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      for await (const chunk of stream) {
        const textPart = chunk.text;
        if (textPart) {
          res.write(`data: ${JSON.stringify({ text: textPart })}\n\n`);
        }
      }

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Chatbox failed to respond.';
      console.error('[/api/gemini-chat] error:', message);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      } else {
        res.status(500).json({ error: message });
      }
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prostuti server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
