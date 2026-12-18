// # Copyright 2026, University of Maryland, All Rights Reserved

export interface CdfData {
    x: Float64Array;
    y: Array<number | null>;
}

export function createCdfData(values: Float64Array, complementary = false, logY = false): CdfData {
    values.sort();
    const count = values.length;
    const y = new Array<number | null>(count);

    for (let start = 0; start < count;) {
        let end = start + 1;
        while (end < count && values[end] === values[start]) end++;
        const fraction = end / count;
        const value = complementary ? 1 - fraction : fraction;
        const plottedValue = logY && value <= 0 ? null : value;
        for (let i = start; i < end; i++) y[i] = plottedValue;
        start = end;
    }

    return { x: values, y };
}
