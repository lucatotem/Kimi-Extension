// Thinking controls and API request parameters shared by all model catalogs.

import type * as vscode from "vscode";
import { KIMI_CODE_MODELS } from "./presets";
import type { KimiChatRequest, KimiPreset, KimiReasoningEffort } from "./types";

export type ReasoningEffort = "none" | KimiReasoningEffort;

function thinkingOptions(preset: KimiPreset): ReasoningEffort[] {
  const { canDisableThinking, supportsReasoningEffort, supportsPreservedThinking } = preset.capabilities;
  if (preset.modelId === "kimi-k3.2-flash") {
    return ["low", "medium", "high", "xhigh", "max"];
  }
  const values: ReasoningEffort[] = canDisableThinking ? ["none"] : [];
  if (supportsReasoningEffort) {
    values.push("low", "high", "max");
  } else {
    values.push("high");
    if (canDisableThinking && supportsPreservedThinking && preset.modelId !== "kimi-for-coding-highspeed") {
      values.push("max");
    }
  }
  return values;
}

export function buildThinkingSchema(preset: KimiPreset): object {
  const values = thinkingOptions(preset);

  return {
    properties: {
      reasoningEffort: {
        type: "string",
        title: "Thinking",
        enum: values,
        enumItemLabels: values.map((value) => {
          if (value === "high" && !preset.capabilities.supportsReasoningEffort) return "On";
          return value === "xhigh" ? "Extra High" : value[0].toUpperCase() + value.slice(1);
        }),
        enumDescriptions: values.map((value) => descriptionForThinkingEffort(value, preset)),
        default: preset.capabilities.defaultReasoningEffort ?? "high",
        group: "navigation",
      },
    },
  };
}

function descriptionForThinkingEffort(value: ReasoningEffort, preset: KimiPreset): string {
  if (value === "none") {
    if (preset.modelId === "k3" || preset.modelId === "k3-256k" ||
      preset.modelId === "kimi-for-coding-highspeed") {
      return "Disable thinking and route this Kimi Code request to K2.8 Preview.";
    }
    return "Disable Kimi thinking for faster replies when the model supports it.";
  }
  if (preset.capabilities.supportsReasoningEffort) {
    return `Use Kimi's ${value} reasoning effort for this request.`;
  }
  if (value === "max" && preset.capabilities.supportsPreservedThinking) {
    return "Enable thinking and keep previous reasoning content across turns.";
  }
  return "Enable Kimi thinking for the current request.";
}

export function getConfiguredThinkingEffort(
  options: vscode.ProvideLanguageModelChatResponseOptions,
  preset: KimiPreset,
): ReasoningEffort {
  const rawOptions = options as {
    modelConfiguration?: { reasoningEffort?: unknown };
    configuration?: { reasoningEffort?: unknown };
  };
  const configured = rawOptions.modelConfiguration?.reasoningEffort ??
    rawOptions.configuration?.reasoningEffort ?? options.modelOptions?.reasoningEffort;
  return normalizeEffort(preset, configured);
}

function normalizeEffort(preset: KimiPreset, configured: unknown): ReasoningEffort {
  const selected = thinkingOptions(preset).find((value) => value === configured);
  if (selected) return selected;

  // Kimi Code maps these inputs to its three native levels.
  if (preset.capabilities.supportsReasoningEffort && KIMI_CODE_MODELS.some((m) => m.modelId === preset.modelId)) {
    if (configured === "medium") return "high";
    if (configured === "xhigh") return "max";
  }
  return preset.capabilities.defaultReasoningEffort ?? "high";
}

export function applyThinkingConfig(
  request: KimiChatRequest,
  preset: KimiPreset,
  effort: ReasoningEffort,
): void {
  effort = normalizeEffort(preset, effort);
  if (effort === "none" && preset.capabilities.canDisableThinking) {
    request.thinking = { type: "disabled" };
    return;
  }

  if (preset.capabilities.supportsReasoningEffort) {
    request.reasoning_effort = effort === "none"
      ? (preset.capabilities.defaultReasoningEffort ?? "high") : effort;
    return;
  }

  if (!preset.capabilities.thinking || preset.capabilities.alwaysThinking) {
    return;
  }

  request.thinking = { type: "enabled" };
  if (effort === "max" && preset.capabilities.supportsPreservedThinking) {
    request.thinking.keep = "all";
  }
}

