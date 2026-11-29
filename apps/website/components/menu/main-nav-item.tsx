import assertUnreachable from "@helpers/assert-unreachable";
import type { NavItemQueryResult } from "@queries/live/getNavItems";
import Link from "next/link";
import styles from "./main-nav-item.module.css";

type Props = Readonly<{
	item: Omit<NavItemQueryResult, "id">;
}>;

export default function MainNavItem({
	item: {
		name,
		pageInfo: { type, slug },
	},
}: Props) {
	let url: string;
	switch (type) {
		case "page": {
			const currentSlug = slug?.current;
			url = currentSlug ? `/${currentSlug}` : "/";
			break;
		}
		case "recipesPage": {
			url = "/recipe";
			break;
		}
		case "tagsPage": {
			url = "/tags";
			break;
		}
		case "aboutPage": {
			url = "/about";
			break;
		}
		default: {
			assertUnreachable(type);
		}
	}
	return (
		<Link className={styles.mainNavItem} href={url}>
			{name}
		</Link>
	);
}
