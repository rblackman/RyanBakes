import navItemHref from "@helpers/nav-item-href";
import type { NavItemQueryResult } from "@queries/live/getNavItems";
import Link from "next/link";
import styles from "./main-nav-item.module.css";

type Props = Readonly<{
	item: Omit<NavItemQueryResult, "id">;
}>;

export default function MainNavItem({ item: { name, pageInfo } }: Props) {
	return (
		<Link className={styles.mainNavItem} href={navItemHref(pageInfo)}>
			{name}
		</Link>
	);
}
