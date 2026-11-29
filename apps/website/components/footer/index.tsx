import MainNavItem from "@components/menu/main-nav-item";
import navItemHref from "@helpers/nav-item-href";
import getAboutPage from "@queries/live/getAboutPage";
import getNavItems from "@queries/live/getNavItems";
import getSiteConfig from "@queries/live/getSiteConfig";
import { defaultSiteTitle } from "@shared/config/site-defaults";
import Link from "next/link";
import { stegaClean } from "next-sanity";
import "server-only";
import styles from "./footer.module.css";

/**
 * Site footer: the site name and the same links as the main menu, so a long recipe doesn't end in a dead end.
 * Once the About page is published it is always linked here, even when the menu doesn't list it.
 */
export default async function Footer() {
	const [{ title }, navItems, about] = await Promise.all([getSiteConfig(), getNavItems(), getAboutPage()]);
	const siteName = title && stegaClean(title).trim() ? title : defaultSiteTitle;
	const aboutName = about?.title && stegaClean(about.title).trim() ? about.title : "About";
	// Any menu item that already reaches /about counts, including an older general page with the slug "about".
	const showAbout = about !== null && !navItems.some(({ pageInfo }) => stegaClean(navItemHref(pageInfo)) === "/about");

	return (
		<div className={styles.footerWrap}>
			<footer className={styles.footer}>
				<p className={styles.siteName}>
					<Link href="/">{siteName}</Link>
				</p>

				{(navItems.length > 0 || showAbout) && (
					<nav aria-label="Footer">
						<ul className={styles.navList}>
							{navItems.map(({ id, ...item }) => (
								<li key={id}>
									<MainNavItem item={item} />
								</li>
							))}
							{showAbout && (
								<li>
									<MainNavItem item={{ name: aboutName, pageInfo: { type: "aboutPage", slug: null } }} />
								</li>
							)}
						</ul>
					</nav>
				)}
			</footer>
		</div>
	);
}
