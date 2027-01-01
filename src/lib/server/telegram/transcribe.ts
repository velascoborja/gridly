import { gateway } from "@ai-sdk/gateway";
import { NoTranscriptGeneratedError, transcribe } from "ai";
import { extractTranscriptionCostUsd } from "@/lib/ai-usage";
import { TELEGRAM_VOICE_MAX_FILE_BYTES, type TelegramVoiceNote } from "@/lib/telegram";
import { recordAiUsageStep } from "@/lib/server/ai-usage";
import { downloadTelegramFile } from "./api";

// Downloads a Telegram voice note and transcribes it through Vercel AI Gateway,
// charging the transcription cost to the user's shared monthly AI usage cap.
// See docs/features/telegram-assistant.md.

const TRANSCRIPTION_TIMEOUT_MS = 30_000;

export interface TranscribeTelegramVoiceInput {
  userId: string;
  locale: "es" | "en";
  voice: TelegramVoiceNote;
  modelId: string;
  abortSignal?: AbortSignal;
}

export interface TranscribeTelegramVoiceResult {
  text: string;
  durationInSeconds: number;
  costUsd: number;
}

type TranscriptionProviderOptions = Parameters<typeof transcribe>[0]["providerOptions"];

function buildTranscriptionProviderOptions(
  modelId: string,
  locale: "es" | "en"
): TranscriptionProviderOptions {
  if (modelId.startsWith("deepgram/")) {
    return { deepgram: { language: locale, smartFormat: true } };
  }
  if (modelId.startsWith("openai/")) {
    return { openai: { language: locale } };
  }
  return undefined;
}

/**
 * Downloads the voice note from Telegram and runs speech-to-text through Vercel
 * AI Gateway. Silent or unintelligible clips resolve to an empty `text` instead
 * of throwing.
 */
export async function transcribeTelegramVoice(
  input: TranscribeTelegramVoiceInput
): Promise<TranscribeTelegramVoiceResult> {
  const audio = await downloadTelegramFile(input.voice.fileId, {
    maxBytes: TELEGRAM_VOICE_MAX_FILE_BYTES,
    abortSignal: input.abortSignal,
  });

  const signals = [AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS)];
  if (input.abortSignal) signals.push(input.abortSignal);

  const providerOptions = buildTranscriptionProviderOptions(input.modelId, input.locale);

  try {
    const result = await transcribe({
      model: gateway.transcriptionModel(input.modelId),
      audio,
      ...(providerOptions ? { providerOptions } : {}),
      abortSignal: AbortSignal.any(signals),
    });

    const durationInSeconds =
      typeof result.durationInSeconds === "number" && Number.isFinite(result.durationInSeconds)
        ? result.durationInSeconds
        : input.voice.duration;

    const costUsd = extractTranscriptionCostUsd(
      result.providerMetadata as Record<string, unknown> | undefined,
      durationInSeconds
    );

    await recordAiUsageStep(input.userId, {
      costUsd,
      inputTokens: 0,
      outputTokens: 0,
      incrementRequests: false,
    }).catch((usageError) => {
      console.error("Failed to record Telegram voice transcription usage:", usageError);
    });

    return {
      text: result.text.trim(),
      durationInSeconds,
      costUsd,
    };
  } catch (error) {
    if (NoTranscriptGeneratedError.isInstance(error)) {
      return {
        text: "",
        durationInSeconds: input.voice.duration,
        costUsd: 0,
      };
    }
    throw error;
  }
}
