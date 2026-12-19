/**
 * Cross-platform native module interface for on-device Handwriting Recognition.
 *
 * Architecture roadmap:
 * - Android (Phase 3): Expo Native Module wrapping Google ML Kit Digital Ink Recognition.
 * - iOS (Phase 3): Expo Native Module wrapping Apple Vision VNRecognizeTextRequest
 *   (or PKDrawing snapshot -> Vision OCR) for on-device offline recognition.
 * - Fallback (Phase 1 / unsupported platforms): deterministic no-op stub reporting unavailable.
 */

import type { Stroke } from '../data/models/types';

export interface RecognitionCandidate {
  text: string;
  confidence: number;
}

export interface RecognitionResult {
  languageTag: string;
  candidates: RecognitionCandidate[];
  engine: 'mlkit' | 'apple_vision' | 'unavailable';
}

export interface HandwritingRecognizer {
  readonly isAvailable: boolean;
  readonly engineName: 'mlkit' | 'apple_vision' | 'unavailable';
  ensureLanguageModel(languageTag: string): Promise<boolean>;
  recognizeStrokes(strokes: Stroke[], languageTag?: string): Promise<RecognitionResult>;
}

class StubHandwritingRecognizer implements HandwritingRecognizer {
  readonly isAvailable = false;
  readonly engineName = 'unavailable' as const;

  async ensureLanguageModel(_languageTag: string): Promise<boolean> {
    return false;
  }

  async recognizeStrokes(
    _strokes: Stroke[],
    languageTag = 'en-US',
  ): Promise<RecognitionResult> {
    return {
      languageTag,
      candidates: [],
      engine: 'unavailable',
    };
  }
}

export const handwritingRecognizer: HandwritingRecognizer = new StubHandwritingRecognizer();
