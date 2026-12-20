import { FcScatterPlot } from "react-icons/fc";
import { defineArrayMember, defineField, defineType } from "sanity";

/**
 * What a cup of an ingredient, or one counted item, weighs. A shared list: seeded from published
 * weight charts and open to your own entries, so recipe lines can switch between cups and grams
 * without each line repeating the number.
 */
export default defineType({
	name: "ingredientWeight",
	title: "Ingredient weight",
	type: "document",
	icon: FcScatterPlot,
	fieldsets: [
		{
			name: "measured",
			title: "As the source gives it",
			description: "Kept for checking. Grams per cup or each below is what recipes use.",
			options: { collapsible: true, collapsed: false },
		},
	],
	fields: [
		defineField({
			name: "name",
			title: "Name",
			type: "string",
			description:
				"As you'd search for it, e.g. All-Purpose Flour. Brands or styles that weigh differently get their own entry.",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "aliases",
			title: "Other names",
			type: "array",
			of: [defineArrayMember({ type: "string" })],
			options: { layout: "tags" },
			description: "Other names to find it by, e.g. AP flour.",
		}),
		defineField({
			name: "gramsPerCup",
			title: "Grams per cup",
			type: "number",
			description: "What one level US cup weighs. For things measured by volume.",
			validation: (Rule) => [
				Rule.positive(),
				Rule.custom((value, context) => {
					const document = context.document as { gramsEach?: number } | undefined;
					if (typeof value !== "number" && typeof document?.gramsEach !== "number") {
						return "Fill in grams per cup or grams each, so recipes can convert it.";
					}
					return true;
				}).warning(),
			],
		}),
		defineField({
			name: "gramsEach",
			title: "Grams each",
			type: "number",
			description: "What one item weighs, for counted things such as a large egg (50).",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "eachLabel",
			title: "Each means",
			type: "string",
			description: "Optional, what one item is, e.g. large or stick.",
			hidden: ({ document }) => typeof (document as { gramsEach?: number } | undefined)?.gramsEach !== "number",
		}),
		defineField({
			name: "volume",
			title: "Measure",
			type: "string",
			description: "The amount the source weighed, e.g. 1/2 cup or 1 large.",
			fieldset: "measured",
		}),
		defineField({
			name: "gramsMin",
			title: "Grams",
			type: "number",
			description: "What that measure weighs. For a range, the low end.",
			fieldset: "measured",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "gramsMax",
			title: "Grams, high end",
			type: "number",
			description: "Only for a range such as 140 to 170. Recipes then use the middle and show about.",
			fieldset: "measured",
			validation: (Rule) =>
				Rule.custom((value, context) => {
					const low = (context.document as { gramsMin?: number } | undefined)?.gramsMin;
					if (typeof value === "number" && typeof low === "number" && value < low) {
						return "The high end can't be below the low end.";
					}
					return true;
				}),
		}),
		defineField({
			name: "source",
			title: "Source",
			type: "object",
			description: "Where the number came from: a chart, a package label, or your own scale.",
			fields: [
				defineField({
					name: "name",
					title: "Name",
					type: "string",
					description: "e.g. King Arthur Baking, USDA FoodData Central, or My own scale.",
					validation: (Rule) => Rule.required(),
				}),
				defineField({ name: "url", title: "Link", type: "url" }),
				defineField({ name: "importedAt", title: "Imported", type: "date", readOnly: true }),
			],
		}),
		defineField({
			name: "keepOnImport",
			title: "Keep my changes when the list is imported again",
			type: "boolean",
			description: "Turn on after editing an imported entry, so a later import leaves it alone.",
			initialValue: false,
		}),
		defineField({
			name: "notes",
			title: "Notes",
			type: "text",
			rows: 2,
		}),
	],
	orderings: [{ title: "Name", name: "nameAsc", by: [{ field: "name", direction: "asc" }] }],
	preview: {
		select: { name: "name", perCup: "gramsPerCup", each: "gramsEach", eachLabel: "eachLabel", source: "source.name" },
		prepare({ name, perCup, each, eachLabel, source }) {
			const value =
				typeof perCup === "number"
					? `${perCup} g per cup`
					: typeof each === "number"
						? `${each} g each${eachLabel ? ` (${eachLabel})` : ""}`
						: "No weight yet";
			return { title: name ?? "Unnamed ingredient", subtitle: [value, source].filter(Boolean).join(" · ") };
		},
	},
});
