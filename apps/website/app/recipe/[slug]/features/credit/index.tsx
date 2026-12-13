import type { Recipe } from "@ryan-bakes/sanity-types";
import { stegaClean } from "next-sanity";
import styles from "./credit.module.css";

type Props = Readonly<{
	source: Recipe["source"];
}>;

function safeHref(url: string | undefined): string | undefined {
	const cleaned = stegaClean(url)?.trim();
	if (!cleaned) {
		return undefined;
	}

	try {
		const parsed = new URL(cleaned);
		return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
	} catch {
		return undefined;
	}
}

/** "Original recipe by <author>", linked to the original when there is a link. Hidden without an author. */
export default function RecipeCredit({ source }: Props) {
	const author = source?.author?.trim();
	if (!author) {
		return null;
	}

	const href = safeHref(source?.url);

	return <p className={styles.credit}>Original recipe by {href ? <a href={href}>{author}</a> : author}</p>;
}
