import { dashboardTool, projectInfoWidget, projectUsersWidget } from "@sanity/dashboard";
import { visionTool } from "@sanity/vision";
import { defineConfig } from "sanity";
import { presentationTool } from "sanity/presentation";
import { structureTool } from "sanity/structure";

import { resolve } from "./presentation/resolve";
import { schemaTypes } from "./schemas";
import { singletonTypes } from "./singletons";
import { deskStructure } from "./structure";

// Singletons can be edited and published, but not duplicated, deleted or created a second time.
const singletonActions = new Set(["publish", "discardChanges", "restore"]);

const dataset = process.env.SANITY_STUDIO_DATASET ?? "production";

const previewOrigin = process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://ryan-bakes.com";

// Every Vercel preview of this project, branch aliases and per-commit URLs alike. Paste one into the
// Presentation address bar to edit against that preview. Vercel Authentication protects previews, so
// Presentation needs the bypass secret (`pnpm --filter cms preview:bypass`, see ARCHITECTURE.md).
const vercelPreviewOrigins = "https://ryan-bakes-*-ryan-blackmans-projects.vercel.app";

export default defineConfig({
	name: "default",
	title: "Ryan Bakes",
	projectId: "t4mzu70v",
	dataset,

	plugins: [
		structureTool({ structure: deskStructure }),
		visionTool(),
		presentationTool({
			resolve,
			previewUrl: {
				initial: previewOrigin,
				previewMode: {
					// Relative, so draft mode turns on for whichever allowed origin the preview shows.
					enable: "/api/draft-mode/enable",
				},
			},
			allowOrigins: ["http://localhost:3000", "https://ryan-bakes.com", vercelPreviewOrigins],
		}),
		dashboardTool({
			widgets: [projectInfoWidget(), projectUsersWidget()],
		}),
	],

	schema: {
		types: schemaTypes,
		templates: (templates) => templates.filter(({ schemaType }) => !singletonTypes.has(schemaType)),
	},

	document: {
		actions: (actions, { schemaType }) =>
			singletonTypes.has(schemaType)
				? actions.filter(({ action }) => action !== undefined && singletonActions.has(action))
				: actions,
	},
});
