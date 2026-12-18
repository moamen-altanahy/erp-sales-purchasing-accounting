import { numeric } from '../../src/common/transformers/numeric.transformer';

describe('numeric transformer', () => {
    it('keeps null as null instead of turning it into 0', () => {
        expect(numeric.from(null)).toBeNull();
    });

    it('parses the string Postgres returns for a numeric column', () => {
        expect(numeric.from('1234.56')).toBe(1234.56);
    });

    it('passes numbers through unchanged when writing', () => {
        expect(numeric.to(10.5)).toBe(10.5);
    });
});
