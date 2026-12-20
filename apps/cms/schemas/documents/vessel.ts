import { FcPackage } from "react-icons/fc";
import { defineField, defineType } from "sanity";

type VesselParent = { shape?: string } | undefined;

function isRound(parent: unknown): boolean {
	return (parent as VesselParent)?.shape === "round";
}

function isRectangle(parent: unknown): boolean {
	return (parent as VesselParent)?.shape === "rectangle";
}

function requiredFor(shape: "round" | "rectangle", label: string) {
	return (value: unknown, context: { document?: unknown }) => {
		const document = context.document as VesselParent;
		if (document?.shape !== shape) {
			return true;
		}
		if (typeof value !== "number" || value <= 0) {
			return `${label} is needed for a ${shape} pan.`;
		}
		return true;
	};
}

function formatInches(value: unknown): string | undefined {
	return typeof value === "number" && value > 0 ? `${value} in` : undefined;
}

export default defineType({
	name: "vessel",
	title: "Pan or pot",
	type: "document",
	icon: FcPackage,
	description: "A pan, pot or other vessel a recipe can be made in. Recipes scale between these by size.",
	fieldsets: [{ name: "size", title: "Size", description: "In inches, measured across the top as makers list them." }],
	fields: [
		defineField({
			name: "name",
			title: "Name",
			type: "string",
			description: "What you call it, e.g. Lloyd 12-inch round deep dish or Misen Dutch oven.",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "slug",
			title: "Slug",
			type: "slug",
			description: "Used in a recipe's address when a reader picks this pan (?pan=<slug>). Click Generate.",
			options: { source: "name", maxLength: 64 },
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "kind",
			title: "Kind",
			type: "string",
			options: {
				list: [
					{ title: "Sheet pan", value: "sheetPan" },
					{ title: "Round pan", value: "roundPan" },
					{ title: "Rectangular pan", value: "rectangularPan" },
					{ title: "Casserole", value: "casserole" },
					{ title: "Loaf pan", value: "loafPan" },
					{ title: "Skillet", value: "skillet" },
					{ title: "Dutch oven", value: "dutchOven" },
					{ title: "Pot", value: "pot" },
					{ title: "Bottle or jar", value: "bottle" },
					{ title: "Other", value: "other" },
				],
			},
		}),
		defineField({
			name: "shape",
			title: "Shape",
			type: "string",
			options: {
				list: [
					{ title: "Round", value: "round" },
					{ title: "Rectangle", value: "rectangle" },
				],
				layout: "radio",
				direction: "horizontal",
			},
			initialValue: "round",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "diameter",
			title: "Diameter",
			type: "number",
			fieldset: "size",
			hidden: ({ document }) => !isRound(document),
			validation: (Rule) => Rule.custom(requiredFor("round", "Diameter")),
		}),
		defineField({
			name: "bottomDiameter",
			title: "Bottom diameter",
			type: "number",
			description: "Optional, for sloped sides such as a skillet. Pan oil and other per-pan amounts follow the bottom.",
			fieldset: "size",
			hidden: ({ document }) => !isRound(document),
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "length",
			title: "Length",
			type: "number",
			fieldset: "size",
			hidden: ({ document }) => !isRectangle(document),
			validation: (Rule) => Rule.custom(requiredFor("rectangle", "Length")),
		}),
		defineField({
			name: "width",
			title: "Width",
			type: "number",
			fieldset: "size",
			hidden: ({ document }) => !isRectangle(document),
			validation: (Rule) => Rule.custom(requiredFor("rectangle", "Width")),
		}),
		defineField({
			name: "bottomLength",
			title: "Bottom length",
			type: "number",
			description: "Optional, for sloped sides.",
			fieldset: "size",
			hidden: ({ document }) => !isRectangle(document),
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "bottomWidth",
			title: "Bottom width",
			type: "number",
			description: "Optional, for sloped sides.",
			fieldset: "size",
			hidden: ({ document }) => !isRectangle(document),
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "depth",
			title: "Depth",
			type: "number",
			description: "Optional. Needed when a recipe compares pans by volume (deep fills, casseroles).",
			fieldset: "size",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "capacity",
			title: "Capacity (quarts)",
			type: "number",
			description:
				"Optional. Enter the maker's number for pots and Dutch ovens; otherwise it's worked out from the size.",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "maxFill",
			title: "Fill limit (%)",
			type: "number",
			description:
				"How full a batch may get before a bigger one stops being offered. 75% is a rule of thumb, not a measured limit.",
			initialValue: 75,
			validation: (Rule) => Rule.min(10).max(100),
		}),
		defineField({
			name: "owned",
			title: "How many you own",
			type: "number",
			description: "A recipe that scales by adding pans never offers more pans than this.",
			initialValue: 1,
			validation: (Rule) => Rule.required().integer().min(1),
		}),
		defineField({
			name: "notes",
			title: "Notes",
			type: "string",
			description: "Optional, e.g. aluminum, cast iron or dark nonstick.",
		}),
	],
	orderings: [{ title: "Name", name: "name", by: [{ field: "name", direction: "asc" }] }],
	preview: {
		select: {
			name: "name",
			shape: "shape",
			diameter: "diameter",
			length: "length",
			width: "width",
			depth: "depth",
			capacity: "capacity",
			owned: "owned",
		},
		prepare({ name, shape, diameter, length, width, depth, capacity, owned }) {
			const size =
				shape === "round"
					? formatInches(diameter)
					: typeof length === "number" && typeof width === "number"
						? `${width} × ${length} in`
						: undefined;
			const parts = [
				size,
				formatInches(depth) ? `${depth} in deep` : undefined,
				typeof capacity === "number" ? `${capacity} qt` : undefined,
				typeof owned === "number" && owned > 1 ? `${owned} owned` : undefined,
			];
			return { title: name ?? "Unnamed pan", subtitle: parts.filter(Boolean).join(" · "), media: FcPackage };
		},
	},
});
