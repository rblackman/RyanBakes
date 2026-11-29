import Heading from "@components/ui/heading";
import Image from "@components/ui/image";
import JsonLd from "@components/ui/json-ld";
import PortableText from "@components/ui/portable-text";
import buildPageMetadata, { type SocialImage } from "@helpers/page-metadata";
import buildBreadcrumbJsonLd from "@helpers/structured-data/breadcrumbs";
import portableTextToPlainText from "@helpers/structured-data/plain-text";
import truncateDescription from "@helpers/truncate-description";
import getAboutPage from "@queries/live/getAboutPage";
import { socialImageUrl } from "@shared/lib/image";
import getSiteInfo from "@shared/lib/site-info";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { stegaClean } from "next-sanity";
import "server-only";
import styles from "./about-page.module.css";

const path = "/about";
const defaultTitle = "About";
// Portrait crop for the photo; the CDN crops around the hotspot set in the Studio.
const photoWidth = 320;
const photoAspectRatio = 4 / 5;

export async function generateMetadata(): Promise<Metadata> {
	const [about, site] = await Promise.all([getAboutPage(), getSiteInfo()]);

	if (!about) {
		return buildPageMetadata({ site, title: defaultTitle, path, noIndex: true });
	}

	const title = stegaClean(about.title)?.trim() || defaultTitle;
	const body = portableTextToPlainText(stegaClean(about.body));
	const description =
		stegaClean(about.description)?.trim() || (body ? truncateDescription(body) : `About ${site.title}.`);
	const sharingDescription = stegaClean(about.ogDescription)?.trim();
	// The sharing image is optional and falls back to the photo.
	const sharingImage = about.openGraphImage?.asset ? about.openGraphImage : about.photo;

	let ogImage: SocialImage | undefined;
	let twitterImage: SocialImage | undefined;

	if (sharingImage?.asset) {
		const alt = sharingImage.emptyAlt ? undefined : stegaClean(sharingImage.alt)?.trim() || undefined;
		ogImage = { url: socialImageUrl(sharingImage, 1200, 630), width: 1200, height: 630, alt };
		twitterImage = { url: socialImageUrl(sharingImage, 1200, 600), width: 1200, height: 600, alt };
	}

	return buildPageMetadata({
		site,
		title,
		description,
		socialDescription: sharingDescription,
		path,
		ogImage,
		twitterImage,
		noIndex: about.disallowRobots === true,
	});
}

export default async function Page() {
	const [about, site] = await Promise.all([getAboutPage(), getSiteInfo()]);

	// Nothing to show until the About page is published in the Studio.
	if (!about) {
		notFound();
	}

	const title = about.title?.trim() ? about.title : defaultTitle;
	const body = about.body ?? [];
	const photo = about.photo?.asset ? about.photo : undefined;

	const breadcrumbs = buildBreadcrumbJsonLd([
		{ name: "Home", url: site.baseUrl },
		{ name: stegaClean(title)?.trim() || defaultTitle, url: new URL(path, site.baseUrl).toString() },
	]);

	return (
		<div className="content">
			{breadcrumbs && <JsonLd data={breadcrumbs} />}
			<Heading level={1}>{title}</Heading>

			<div className={photo ? styles.withPhoto : undefined}>
				{photo && (
					<Image image={photo} width={photoWidth} aspectRatio={photoAspectRatio} className={styles.photo} preload />
				)}

				{body.length > 0 && (
					<div className={styles.body}>
						<PortableText value={body} />
					</div>
				)}
			</div>
		</div>
	);
}
