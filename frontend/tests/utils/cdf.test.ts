import { describe, expect, it } from 'vitest';
import { createCdfData } from '../../src/utils/cdf';

describe('createCdfData', () => {
    it('sorts values and assigns tied values the group cumulative fraction', () => {
        const { x, y } = createCdfData(new Float64Array([3, 2, 1, 2]));
        expect(Array.from(x)).toEqual([1, 2, 2, 3]);
        expect(y).toEqual([0.25, 0.75, 0.75, 1]);
    });

    it('calculates complementary fractions and omits zero values on log Y axes', () => {
        const { y } = createCdfData(new Float64Array([4, 1, 3, 2]), true, true);
        expect(y).toEqual([0.75, 0.5, 0.25, null]);
    });
});
