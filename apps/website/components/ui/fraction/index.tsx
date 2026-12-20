import { splitAmountParts } from "@ryan-bakes/recipe-scaling";
import styles from "./fraction.module.css";

function FractionPart({ val }: Readonly<{ val: string }>) {
	const slash = val.indexOf("/");
	if (slash > 0) {
		const numerator = val.slice(0, slash).trim();
		const denominator = val.slice(slash + 1).trim();
		return (
			<>
				<sup className={styles.numerator}>{numerator}</sup>
				<span className={styles.divide}>/</span>
				<sub className={styles.denominator}>{denominator}</sub>
			</>
		);
	}
	return <span>{val}</span>;
}

/** An amount with its fractions set as small numerator over denominator. Works on server and client. */
export default function Fraction({ val }: Readonly<{ val: string }>) {
	// Amounts may be stored as decimals ("0.25"); show them as fractions ("1/4").
	return (
		<>
			{splitAmountParts(val).map(({ key, text }) => (
				<FractionPart val={text} key={key} />
			))}
		</>
	);
}
