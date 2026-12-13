import { shareCardTitleSize } from "@helpers/share-card";

// ImageResponse (Satori) can't read CSS variables or modules, so the card takes the literal values of
// the tokens in styles/variables.css: --primary, --primary-dark, --primary-contrast and
// --secondary-on-primary. Keep them in step if the palette changes.
const colors = {
	primary: "#163a63",
	primaryDark: "#0e2643",
	contrast: "#fdfdfb",
	accent: "#6fd3a5",
} as const;

/** Family names the card's fonts are registered under in the ImageResponse options. */
export const titleCardFonts = {
	heading: "EB Garamond",
	sans: "Source Sans 3",
} as const;

type Props = Readonly<{
	title: string;
	siteName: string;
	/** The site's host, e.g. ryan-bakes.com. */
	host: string;
}>;

/**
 * The title card for a recipe without a photo: the enamel blue of the recipe title band, the site
 * name in the jade accent, and the title in EB Garamond, set low on the card like the band on a page.
 */
export default function TitleCard({ title, siteName, host }: Props) {
	return (
		<div
			style={{
				width: "100%",
				height: "100%",
				display: "flex",
				flexDirection: "column",
				justifyContent: "space-between",
				padding: "72px 88px",
				backgroundColor: colors.primary,
				backgroundImage: `linear-gradient(160deg, ${colors.primary} 55%, ${colors.primaryDark} 100%)`,
				color: colors.contrast,
			}}
		>
			<div
				style={{
					display: "flex",
					fontFamily: titleCardFonts.sans,
					fontWeight: 600,
					fontSize: 30,
					letterSpacing: "0.12em",
					textTransform: "uppercase",
					color: colors.accent,
				}}
			>
				{siteName}
			</div>
			<div style={{ display: "flex", flexDirection: "column" }}>
				<div style={{ display: "flex", width: 112, height: 6, marginBottom: 32, backgroundColor: colors.accent }} />
				<div
					style={{
						display: "block",
						fontFamily: titleCardFonts.heading,
						fontWeight: 500,
						fontSize: shareCardTitleSize(title),
						lineHeight: 1.08,
						lineClamp: 3,
					}}
				>
					{title}
				</div>
				<div
					style={{
						display: "flex",
						marginTop: 36,
						fontFamily: titleCardFonts.sans,
						fontWeight: 600,
						fontSize: 26,
						color: colors.contrast,
						opacity: 0.8,
					}}
				>
					{host}
				</div>
			</div>
		</div>
	);
}
