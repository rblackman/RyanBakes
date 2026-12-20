import { FcRuler } from "react-icons/fc";
import { defineField, defineType } from "sanity";
import { warnOnDuplicateUnit } from "../../helpers/validation";

export default defineType({
	name: "unit",
	title: "Unit",
	type: "document",
	icon: FcRuler,
	fields: [
		defineField({
			name: "name",
			title: "Name",
			type: "string",
			description: "Full name, e.g. Tablespoon.",
			validation: (Rule) => [Rule.required(), Rule.custom(warnOnDuplicateUnit).warning()],
		}),
		defineField({
			name: "abbreviation",
			title: "Abbreviation",
			type: "string",
			description: "Short form shown next to the amount, e.g. Tbsp or g.",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "system",
			title: "Measurement System",
			type: "string",
			options: { list: ["Imperial", "Metric"], layout: "radio", direction: "horizontal" },
			initialValue: "Metric",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "type",
			title: "Unit Type",
			type: "string",
			options: { list: ["Volume", "Weight"], layout: "radio", direction: "horizontal" },
			initialValue: "Weight",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "display",
			title: "Display",
			type: "string",
			description: "Fraction shows 0.25 as 1/4 (cups, spoons). Decimal shows the amount as written (grams).",
			options: { list: ["Fraction", "Decimal"], layout: "radio", direction: "horizontal" },
			initialValue: "Decimal",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "noUnit",
			title: "No Unit",
			type: "boolean",
			description: "Hide the unit on the recipe page, e.g. for 2 eggs.",
			initialValue: false,
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "noCount",
			title: "No Count",
			type: "boolean",
			description: "Hide the amount too, e.g. for salt to taste.",
			initialValue: false,
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "kind",
			title: "Kind (for scaling)",
			type: "string",
			description:
				"How amounts in this unit scale. Count is for things counted whole, like eggs, cloves or cans; None hides the amount.",
			options: {
				list: [
					{ title: "Weight", value: "weight" },
					{ title: "Volume", value: "volume" },
					{ title: "Count", value: "count" },
					{ title: "None", value: "none" },
				],
				layout: "radio",
				direction: "horizontal",
			},
			fieldset: "scaling",
			validation: (Rule) => Rule.required().warning("Set the kind so recipes can scale amounts in this unit."),
		}),
		defineField({
			name: "milliliters",
			title: "Milliliters in one",
			type: "number",
			description:
				"For volume units on the teaspoon, tablespoon and cup ladder (tsp 4.93, Tbsp 14.79, cup 236.59), so 6 tsp can show as 2 Tbsp. Leave empty for other volume units.",
			fieldset: "scaling",
			hidden: ({ document }) => (document as { kind?: string } | undefined)?.kind !== "volume",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "grams",
			title: "Grams in one",
			type: "number",
			description:
				"For weight units, so amounts can switch to grams (ounces 28.35, pounds 453.59). Optional for grams, ounces, pounds and kilograms, which are known by name.",
			fieldset: "scaling",
			hidden: ({ document }) => (document as { kind?: string } | undefined)?.kind !== "weight",
			validation: (Rule) => Rule.positive(),
		}),
		defineField({
			name: "rounding",
			title: "Rounding when scaled",
			type: "string",
			description: "How a scaled amount is rounded so it can be measured.",
			options: {
				list: [
					{ title: "Grams: 0.1 under 10, whole above", value: "grams" },
					{ title: "One decimal (ounces)", value: "tenths" },
					{ title: "Nearest 1/8 (spoons)", value: "eighths" },
					{ title: "Nearest 1/4 (cups, pounds)", value: "quarters" },
					{ title: "Counted: halves under 3, then whole", value: "count" },
					{ title: "No rounding", value: "none" },
				],
			},
			fieldset: "scaling",
			validation: (Rule) => Rule.required().warning("Pick how scaled amounts in this unit are rounded."),
		}),
	],
	fieldsets: [
		{
			name: "scaling",
			title: "Scaling and conversion",
			description: "Used when a recipe is scaled, or switched between grams and cups.",
			options: { collapsible: true, collapsed: false },
		},
	],
	orderings: [{ title: "Name", name: "name", by: [{ field: "name", direction: "asc" }] }],
	preview: {
		select: {
			name: "name",
			type: "type",
			system: "system",
			display: "display",
			noUnit: "noUnit",
			noCount: "noCount",
			abbreviation: "abbreviation",
		},
		prepare({ name, type, system, display, noUnit, noCount, abbreviation }) {
			const shown = noUnit ? (noCount ? "Hides amount and unit" : "Hides unit") : abbreviation;
			const subtitle = [shown, type, system, display].filter(Boolean).join(" · ");
			return { title: name, subtitle, media: FcRuler };
		},
	},
});
