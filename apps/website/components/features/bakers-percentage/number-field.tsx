"use client";

import { type ChangeEvent, useEffect, useRef, useState } from "react";

type Props = Readonly<{
	id: string;
	label?: string | undefined;
	value: number;
	/** Decimals shown when the field isn't being edited. */
	digits: number;
	min?: number;
	max?: number | undefined;
	step?: number;
	className?: string | undefined;
	onChange: (value: number) => void;
}>;

function format(value: number, digits: number): string {
	return Number.isFinite(value) ? String(Number(value.toFixed(digits))) : "";
}

/**
 * A number input that lets the reader type freely ("62." on the way to "62.5") and reports each
 * value it can read. While it has focus it keeps what was typed; otherwise it shows the current value.
 */
export default function NumberField({ id, label, value, digits, min = 0, max, step, className, onChange }: Props) {
	const ref = useRef<HTMLInputElement>(null);
	const [text, setText] = useState(() => format(value, digits));

	useEffect(() => {
		if (document.activeElement !== ref.current) {
			setText(format(value, digits));
		}
	}, [value, digits]);

	const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
		const raw = event.target.value;
		setText(raw);
		const parsed = Number(raw);
		if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= min && (max === undefined || parsed <= max)) {
			onChange(parsed);
		}
	};

	return (
		<input
			ref={ref}
			id={id}
			type="number"
			inputMode="decimal"
			min={min}
			max={max}
			step={step ?? "any"}
			value={text}
			aria-label={label}
			className={className}
			onChange={handleChange}
			onBlur={() => setText(format(value, digits))}
		/>
	);
}
