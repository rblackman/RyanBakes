import { defineField, defineType } from "sanity";

export default defineType({
	name: "imageWithAlt",
	title: "Image",
	type: "image",
	options: { hotspot: true },
	fields: [
		defineField({
			name: "alt",
			title: "Alt Text",
			type: "string",
			validation: (Rule) =>
				Rule.custom((alt, ctx) => {
					const parent = ctx.parent as { asset?: unknown; emptyAlt?: boolean } | undefined;
					// Removing an image can leave the object behind without an asset; there is nothing to describe then.
					if (!parent?.asset) {
						return true;
					}
					if (typeof alt === "string" && alt.length > 0) {
						return true;
					}
					if (parent.emptyAlt === true) {
						return true;
					}
					return "Must provide alt text.";
				}),
		}),
		defineField({
			name: "emptyAlt",
			title: "Empty Alt",
			type: "boolean",
			initialValue: false,
		}),
	],
	preview: {
		select: { subtitle: "alt", media: "image" },
		prepare({ subtitle, media }) {
			return { title: "Image", subtitle, media };
		},
	},
});
