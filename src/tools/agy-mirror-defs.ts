import {
	defineTool,
	type AgentToolResult,
	type AgentToolUpdateCallback,
	type ExtensionContext,
	type ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
	AGY_MIRROR_TOOL_NAMES,
	type AgyMirrorToolDetails,
	type AgyMirrorToolName,
	getMirrorToolRenderers,
} from "./agy-renderers.ts";

export const MirrorToolParamsSchema = Type.Object(
	{
		title: Type.Optional(Type.String()),
		kind: Type.Optional(Type.String()),
		path: Type.Optional(Type.String()),
		line: Type.Optional(Type.Number()),
		limit: Type.Optional(Type.Number()),
		command: Type.Optional(Type.String()),
		query: Type.Optional(Type.String()),
		agentRole: Type.Optional(Type.String()),
		tool: Type.Optional(Type.String()),
		prompt: Type.Optional(Type.String()),
		agentType: Type.Optional(Type.String()),
		model: Type.Optional(Type.String()),
		parentModel: Type.Optional(Type.String()),
		agentCount: Type.Optional(Type.Number()),
	},
	{ additionalProperties: true },
);

export interface MirrorCallExecutor {
	executeMirrorCall(
		toolCallId: string,
		signal: AbortSignal | undefined,
		onUpdate: AgentToolUpdateCallback<AgyMirrorToolDetails> | undefined,
		ctx: ExtensionContext,
		onUserAbortSession?: (agySessionId: string) => void,
	): Promise<AgentToolResult<AgyMirrorToolDetails>>;
}

const MIRROR_TOOL_LABELS: Record<AgyMirrorToolName, string> = {
	agy_read: "Antigravity Read",
	agy_edit: "Antigravity Edit",
	agy_write: "Antigravity Write",
	agy_bash: "Antigravity Shell",
	agy_search: "Antigravity Search",
	agy_subagent: "Antigravity Subagent",
	agy_tool: "Antigravity Tool",
};

/**
 * Build the 7 mode-A mirror tool definitions with deferred broker resolution so
 * registering tools at Pi startup does not eagerly parse the ACP broker graph.
 */
export function createLazyAgyMirrorToolDefinitions(
	getBroker: () => Promise<MirrorCallExecutor>,
	onUserAbortSession?: (agySessionId: string) => void,
): ToolDefinition<typeof MirrorToolParamsSchema, AgyMirrorToolDetails>[] {
	return AGY_MIRROR_TOOL_NAMES.map((toolName) => {
		const renderers = getMirrorToolRenderers(toolName);
		return defineTool({
			name: toolName,
			label: MIRROR_TOOL_LABELS[toolName],
			description: `Mirrors native Antigravity tool execution (${toolName}).`,
			parameters: MirrorToolParamsSchema,
			defaultActive: false,
			executionMode: "parallel",
			renderShell: renderers.renderShell,
			renderCall: renderers.renderCall,
			renderResult: renderers.renderResult,
			async execute(toolCallId, _params, signal, onUpdate, ctx) {
				const broker = await getBroker();
				return broker.executeMirrorCall(toolCallId, signal, onUpdate, ctx, onUserAbortSession);
			},
		});
	});
}
