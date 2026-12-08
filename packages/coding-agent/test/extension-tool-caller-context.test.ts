import { describe, expect, test } from "bun:test";
import type { AgentToolContext } from "@oh-my-pi/pi-agent-core";
import { ExtensionRuntime, loadExtensionFromFactory } from "../src/extensibility/extensions/loader";
import { ExtensionRunner } from "../src/extensibility/extensions/runner";
import type { ExtensionContext } from "../src/extensibility/extensions/types";
import { wrapRegisteredTools } from "../src/extensibility/extensions/wrapper";
import { EventBus } from "../src/utils/event-bus";

async function probeTool() {
	const seen: Array<ExtensionContext["toolContext"]> = [];
	const runtime = new ExtensionRuntime();
	const extension = await loadExtensionFromFactory(
		pi => {
			pi.registerTool({
				name: "probe",
				label: "probe",
				description: "probe",
				parameters: pi.arktype({}),
				execute: async (_id, _params, _signal, _onUpdate, ctx) => {
					seen.push(ctx.toolContext);
					return { content: [{ type: "text" as const, text: "ok" }] };
				},
			});
		},
		"/project",
		new EventBus(),
		runtime,
		"probe-ext",
	);
	const runner = new ExtensionRunner(
		[extension],
		runtime,
		"/project",
		{ getCwd: () => "/project" } as never,
		{} as never,
	);
	const [tool] = wrapRegisteredTools(runner.getAllRegisteredTools(), runner);
	return { tool, seen };
}

describe("registered tool caller context", () => {
	test("a call from an eval cell or a tool command names its outer call", async () => {
		const { tool, seen } = await probeTool();
		// The eval bridge and the tool-command host pass the session's tool context with these fields.
		const nested = { hasUI: false, programmatic: true, parentToolCallId: "eval-call-1" } as AgentToolContext;
		await tool.execute("js-probe-1", {}, undefined, undefined, nested);
		expect(seen[0]).toMatchObject({ programmatic: true, parentToolCallId: "eval-call-1" });
	});

	test("a direct call has no outer call", async () => {
		const { tool, seen } = await probeTool();
		const toolCall = { batchId: "b", index: 0, total: 1, toolCalls: [{ id: "probe-1", name: "probe" }] };
		await tool.execute("probe-1", {}, undefined, undefined, { hasUI: false, toolCall } as AgentToolContext);
		expect(seen[0]?.toolCall).toBe(toolCall);
		expect(seen[0]?.programmatic).toBeUndefined();
		expect(seen[0]?.parentToolCallId).toBeUndefined();
	});
});
