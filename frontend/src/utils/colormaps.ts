// # Copyright 2026, University of Maryland, All Rights Reserved

// Shared selector list; the DS9-style ramps are procedural approximations.
export const COLORMAP_OPTIONS = [
    { value: 'gray', label: 'Grayscale' },
    { value: 'heat', label: 'Heat' },
    { value: 'cool', label: 'Cool' },
    { value: 'rainbow', label: 'Rainbow' },
    { value: 'standard', label: 'Standard' },
    { value: 'aips0', label: 'AIPS0' },
    { value: 'bb', label: 'Black Body' },
    { value: 'blue', label: 'Blue' },
    { value: 'green', label: 'Green' },
    { value: 'red', label: 'Red' },
    { value: 'hsv', label: 'HSV' },
    { value: 'plasma', label: 'Plasma' },
] as const;

type RGB = readonly [number, number, number];

const interpolateStops = (position: number, stops: readonly RGB[]): RGB => {
    const scaled = position * (stops.length - 1);
    const start = Math.floor(scaled);
    const fraction = scaled - start;
    const left = stops[start];
    const right = stops[Math.min(start + 1, stops.length - 1)];
    return [
        left[0] + (right[0] - left[0]) * fraction,
        left[1] + (right[1] - left[1]) * fraction,
        left[2] + (right[2] - left[2]) * fraction,
    ];
};

const hsvToRgb = (hue: number): RGB => {
    const sectorPosition = hue * 6;
    const sector = Math.floor(sectorPosition) % 6;
    const fraction = sectorPosition - Math.floor(sectorPosition);
    const descending = 1 - fraction;
    switch (sector) {
        case 0: return [1, fraction, 0];
        case 1: return [descending, 1, 0];
        case 2: return [0, 1, fraction];
        case 3: return [0, descending, 1];
        case 4: return [fraction, 0, 1];
        default: return [1, 0, descending];
    }
};

const rainbowStops: readonly RGB[] = [
    [0, 0, 1], [0, 1, 1], [0, 1, 0], [1, 1, 0], [1, 0, 0]
];
const standardStops: readonly RGB[] = [
    [0, 0, 0], [0, 0, 0.5], [0, 0, 1], [0, 1, 1],
    [0, 1, 0], [1, 1, 0], [1, 0, 0], [1, 1, 1]
];
const aips0Stops: readonly RGB[] = [
    [0, 0, 0], [0, 0, 0.5], [0, 0, 1], [0, 1, 1], [1, 1, 0], [1, 0, 0]
];

// Generates a 256-value RGB Lookup Table (LUT)
export function getColormapLUT(name: string, invert: boolean = false): Uint8Array {
    const lut = new Uint8Array(256 * 3);

    for (let i = 0; i < 256; i++) {
        const norm = i / 255;
        let r = 0, g = 0, b = 0;

        switch (name) {
            case 'heat':
            case 'bb':
                // Black -> red -> yellow -> white.
                r = Math.min(1, norm * 3);
                g = Math.min(1, Math.max(0, norm * 3 - 1));
                b = Math.min(1, Math.max(0, norm * 3 - 2));
                break;
                
            case 'cool':
                r = Math.min(1, Math.max(0, norm * 2 - 1));
                g = Math.min(1, Math.max(0, 1 - norm * 2));
                b = 1;
                break;

            case 'rainbow':
                [r, g, b] = interpolateStops(norm, rainbowStops);
                break;

            case 'standard':
                [r, g, b] = interpolateStops(norm, standardStops);
                break;

            case 'aips0':
                [r, g, b] = interpolateStops(norm, aips0Stops);
                break;

            case 'blue':
                b = norm;
                break;

            case 'green':
                g = norm;
                break;

            case 'red':
                r = norm;
                break;

            case 'hsv':
                [r, g, b] = hsvToRgb(norm);
                break;

            case 'plasma':
                r = Math.min(1, norm * 1.5);
                g = Math.sin(norm * Math.PI);
                b = Math.max(0, 1 - norm * 1.5);
                break;

            case 'gray':
            default:
                r = norm; g = norm; b = norm;
                break;
        }

        // Write to LUT
        lut[i * 3] = Math.floor(r * 255);
        lut[i * 3 + 1] = Math.floor(g * 255);
        lut[i * 3 + 2] = Math.floor(b * 255);
    }

    if (invert) {
        // Reverse the 256-entry RGB LUT
        for (let i = 0; i < 128; i++) {
            const j = 255 - i;
            for (let c = 0; c < 3; c++) {
                const tmp = lut[i * 3 + c];
                lut[i * 3 + c] = lut[j * 3 + c];
                lut[j * 3 + c] = tmp;
            }
        }
    }

    return lut;
}