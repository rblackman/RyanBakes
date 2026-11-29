import { stegaClean } from "@sanity/client/stega";

/**
 * The path of a tag's page. Cleans stega first: in draft mode tags carry invisible characters for
 * visual editing, and those must not end up in the link.
 */
export default function tagHref(tag: string): string {
	return `/tags/${encodeURIComponent(stegaClean(tag))}`;
}
