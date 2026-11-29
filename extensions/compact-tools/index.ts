/**
 * compact-tools: built-in tool results show only the call line until ctrl+o expands them.
 * Errors stay visible. Edit is left alone because its diff lives in the call header.
 */
import type { ExtensionAPI, ToolDefinition } from "@earendil-works/pi-coding-agent";
import {
	createBashToolDefinition,
	createFindToolDefinition,
	createGrepToolDefinition,
	createLsToolDefinition,
	createReadToolDefinition,
	createWriteToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { Container } from "@earendil-works/pi-tui";

function collapse<D extends ToolDefinition<any, any, any>>(pi: ExtensionAPI, def: D): void {
	const original = def.renderResult;
	if (!original) return;
	const renderResult: NonNullable<D["renderResult"]> = (result, options, theme, context) => {
		if (options.expanded || context.isError) return original(result, options, theme, context);
		return new Container();
	};
	pi.registerTool({ ...def, renderResult });
}

export default function (pi: ExtensionAPI) {
	const cwd = process.cwd();
	collapse(pi, createReadToolDefinition(cwd));
	collapse(pi, createBashToolDefinition(cwd));
	collapse(pi, createWriteToolDefinition(cwd));
	collapse(pi, createGrepToolDefinition(cwd));
	collapse(pi, createFindToolDefinition(cwd));
	collapse(pi, createLsToolDefinition(cwd));
}
