import Fraction from "@components/ui/fraction";
import type { Unit, UnitReference } from "@ryan-bakes/sanity-types";
import { stegaClean } from "next-sanity";

type UnitDisplayProps = Readonly<{
	name: string;
	abbreviation: string;
	noUnit: boolean;
	full: boolean;
}>;

function UnitDisplay({ name, abbreviation, noUnit, full }: UnitDisplayProps) {
	if (noUnit) {
		return null;
	}

	return <span>{(full || "short") === "short" ? abbreviation : name}</span>;
}

type AmountProps = Readonly<{
	display: "Fraction" | "Decimal";
	amount: string;
	noCount: boolean;
}>;

function AmountDisplay({ amount, display, noCount }: AmountProps) {
	if (noCount) {
		return null;
	}

	// Clean before comparing: in draft mode the value carries invisible stega characters.
	return stegaClean(display) === "Fraction" ? <Fraction val={amount} /> : <span>{amount}</span>;
}

type Props = Readonly<{
	amount: string;
	unit?: UnitReference;
	units: Unit[];
	full?: boolean;
}>;

export default function IngredientAmount({ amount, unit, units, full = false }: Props) {
	const unitRef = unit?._ref;

	const resolvedUnit = units.find(({ _id }) => {
		return _id === unitRef;
	});

	// If we can't resolve the referenced unit, render amount only.
	if (!resolvedUnit) {
		return <AmountDisplay amount={amount} display="Decimal" noCount={false} />;
	}

	const { display = "Decimal", noCount = false, noUnit = false, name = "", abbreviation = "" } = resolvedUnit;

	// A space between number and unit ("300 g", "1 Tbsp") when both show.
	const needsSpace = !noCount && !noUnit && amount.trim().length > 0;

	return (
		<>
			<AmountDisplay amount={amount} display={display} noCount={noCount} />
			{needsSpace && " "}
			<UnitDisplay name={name} abbreviation={abbreviation} noUnit={noUnit} full={full} />
		</>
	);
}
