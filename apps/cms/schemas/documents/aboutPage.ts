import { FcAbout } from "react-icons/fc";
import { defineField, defineType } from "sanity";
import { warnOnPlaceholderText } from "../../helpers/validation";

/** Content for /about (singleton). The page is live once this document is published. */
export default defineType({
	name: "aboutPage",
	title: "About Page",
	type: "document",
	icon: FcAbout,
	groups: [
		{ name: "content", title: "Content", default: true },
		{ name: "seo", title: "Search and sharing" },
	],
	fields: [
		defineField({
			name: "title",
			title: "Title",
			type: "string",
			description: "Title of the page, shown as its heading, e.g. About.",
			group: "content",
			initialValue: "About",
			validation: (Rule) => Rule.required(),
		}),
		defineField({
			name: "photo",
			title: "Photo",
			type: "imageWithAlt",
			description: "Optional. Shown beside the text on wide screens and above it on phones.",
			group: "content",
			options: { hotspot: true },
		}),
		defineField({
			name: "body",
			title: "Body",
			type: "portableText",
			description: "The text of the page.",
			group: "content",
			validation: (Rule) => [Rule.required(), Rule.custom(warnOnPlaceholderText).warning()],
		}),
		defineField({
			name: "description",
			title: "Description",
			type: "text",
			rows: 3,
			description:
				"Short summary for search engines, about 150 characters. Also used for social sharing unless you fill in the sharing description below. Leave empty to use the start of the body.",
			group: "seo",
			validation: (Rule) =>
				Rule.max(200).warning("Search engines usually cut descriptions off after about 160 characters."),
		}),
		defineField({
			name: "ogDescription",
			title: "Sharing Description",
			type: "text",
			rows: 3,
			description: "Optional. Shown when the page is shared on social media. Leave empty to use the description above.",
			group: "seo",
			validation: (Rule) => Rule.max(300).warning("Most sites cut sharing text off after about 300 characters."),
		}),
		defineField({
			name: "openGraphImage",
			title: "Sharing Image",
			type: "imageWithAlt",
			description:
				"Optional. Shown when the page is shared on social media, cropped to about 1200 x 627. Leave empty to use the photo.",
			group: "seo",
			options: { hotspot: true },
		}),
		defineField({
			name: "disallowRobots",
			title: "Hide from search engines",
			type: "boolean",
			description: "Ask search engines not to index this page, and leave it out of the sitemap.",
			group: "seo",
			initialValue: false,
		}),
	],
	preview: {
		select: { title: "title", media: "photo" },
		prepare({ title, media }) {
			return { title: title ?? "About", subtitle: "/about", media };
		},
	},
});
