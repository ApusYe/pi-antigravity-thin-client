import * as fs from "node:fs";
import type { ThinkingLevelMap } from "@earendil-works/pi-ai";
import type { ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import type { AcpTierInfo } from "../acp/protocol.ts";
import { resolveModelCachePath } from "../config.ts";

export type ChatModelConfig = Extract<ProviderModelConfig, { reasoning: boolean }>;

export const ANTIGRAVITY_PROVIDER_ID = "antigravity";
export const ANTIGRAVITY_API_ID = "antigravity-acp";
export const ANTIGRAVITY_BASE_URL = "acp://antigravity-cli";

export const EFFORT_SUFFIXES = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type EffortSuffix = (typeof EFFORT_SUFFIXES)[number];

export interface DiscoveredCatalogSnapshot {
	version: 1;
	updatedAt: number;
	tier?: AcpTierInfo;
	models: ChatModelConfig[];
	modelEfforts: Record<string, EffortSuffix[]>;
}

const runtimeObservedWindows = new Map<string, number>();

export function recordObservedContextWindow(modelId: string, size: number | undefined): boolean {
	if (typeof size !== "number" || !Number.isFinite(size) || size < 16_000) {
		return false;
	}
	const rounded = Math.floor(size);
	if (runtimeObservedWindows.get(modelId) === rounded) {
		return false;
	}
	runtimeObservedWindows.set(modelId, rounded);
	return true;
}

export function getObservedContextWindow(modelId: string): number | undefined {
	return runtimeObservedWindows.get(modelId);
}

export function hasNonZeroModelCost(cost: ChatModelConfig["cost"] | undefined): boolean {
	if (!cost) return false;
	return cost.input > 0 || cost.output > 0 || cost.cacheRead > 0 || cost.cacheWrite > 0;
}

export function buildThinkingLevelMap(supportedEfforts: readonly string[]): ThinkingLevelMap {
	const allowed = new Set(supportedEfforts.map((e) => e.toLowerCase()));
	return {
		minimal: allowed.has("minimal") ? "minimal" : null,
		low: allowed.has("low") ? "low" : null,
		medium: allowed.has("medium") ? "medium" : null,
		high: allowed.has("high") ? "high" : null,
		xhigh: allowed.has("xhigh") ? "xhigh" : null,
		max: allowed.has("max") ? "max" : null,
	};
}

/**
 * Read the cached model catalog from disk without loading Pi's full built-in
 * provider pricing tables unless a cached model is missing pricing data.
 */
export function readCachedCatalogFast(
	env: NodeJS.ProcessEnv = process.env,
	resolveMissingCost?: (modelId: string, displayName?: string) => ChatModelConfig["cost"],
): { snapshot: DiscoveredCatalogSnapshot; needsCostBackfill: boolean } | undefined {
	try {
		const cachePath = resolveModelCachePath(env);
		if (!fs.existsSync(cachePath)) return undefined;
		const parsed: unknown = JSON.parse(fs.readFileSync(cachePath, "utf8"));
		if (
			typeof parsed !== "object" ||
			parsed === null ||
			!("version" in parsed) ||
			parsed.version !== 1 ||
			!("models" in parsed) ||
			!Array.isArray(parsed.models) ||
			parsed.models.length === 0
		) {
			return undefined;
		}
		const raw = parsed as DiscoveredCatalogSnapshot;
		let needsCostBackfill = false;
		const calibrated = raw.models.map((m) => {
			const hasCost = hasNonZeroModelCost(m.cost);
			if (!hasCost) needsCostBackfill = true;
			return {
				...m,
				cost: hasCost || !resolveMissingCost ? m.cost : resolveMissingCost(m.id, m.name),
				contextWindow: getObservedContextWindow(m.id) ?? m.contextWindow,
			};
		});
		return { snapshot: { ...raw, models: calibrated }, needsCostBackfill };
	} catch {
		return undefined;
	}
}

const ZERO_COST: ChatModelConfig["cost"] = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
};

function makeFallbackSeedModel(
	id: string,
	name: string,
	efforts: EffortSuffix[],
	contextWindow: number,
	maxTokens: number,
): ChatModelConfig {
	return {
		type: "chat",
		id,
		name,
		api: ANTIGRAVITY_API_ID,
		baseUrl: ANTIGRAVITY_BASE_URL,
		reasoning: efforts.length > 0,
		thinkingLevelMap: efforts.length > 0 ? buildThinkingLevelMap(efforts) : undefined,
		input: ["text", "image"],
		cost: { ...ZERO_COST },
		contextWindow: getObservedContextWindow(id) ?? contextWindow,
		maxTokens,
	};
}

/** Offline startup seed models used only before the first disk cache exists. */
export function getFallbackSeedModels(): ChatModelConfig[] {
	return [
		makeFallbackSeedModel("gemini-4-neon", "Gemini 4 Neon", ["low", "medium", "high", "xhigh"], 1_048_576, 65_536),
		makeFallbackSeedModel("gemini-4-carbon", "Gemini 4 Carbon", ["low", "medium", "high"], 1_048_576, 65_536),
		makeFallbackSeedModel("gemini-3.8-flash", "Gemini 3.8 Flash", ["low", "medium", "high"], 1_048_576, 65_536),
		makeFallbackSeedModel("claude-sonnet-5-5", "Claude Sonnet 5.5", ["low", "medium", "high"], 1_000_000, 64_000),
		makeFallbackSeedModel("claude-opus-5-5", "Claude Opus 5.5", ["low", "medium", "high"], 1_000_000, 64_000),
	];
}
