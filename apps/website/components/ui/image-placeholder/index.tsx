import clsx from "clsx";
import { PiCookingPotLight } from "react-icons/pi";
import styles from "./image-placeholder.module.css";

type Props = Readonly<{
	/** Width divided by height, to match the image this stands in for. Leave it out to fill the container. */
	aspectRatio?: number | undefined;
	className?: string | undefined;
}>;

/**
 * Stands in for a recipe photo that hasn't been taken yet, so cards and featured recipes keep their
 * shape. Decorative only: hidden from assistive technology, since the title next to it says what it is.
 */
export default function ImagePlaceholder({ aspectRatio, className }: Props) {
	return (
		<div
			className={clsx(styles.placeholder, className)}
			style={aspectRatio ? { aspectRatio } : undefined}
			aria-hidden="true"
		>
			<PiCookingPotLight className={styles.icon} />
		</div>
	);
}
