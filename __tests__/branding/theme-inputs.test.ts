import { brandingFromLegacyEnv } from '../../src/branding/legacy-env';
import { resolveBranding } from '../../src/branding/resolve';
import { resolveThemeInputs } from '../../src/branding/theme-inputs';
import { resolveTypographyInputs } from '../../src/branding/typography';
import type { TypographyInput } from '../../src/branding/typography';

const CASES: Record<string, Record<string, string>> = {
    empty: {},
    'true-vegan': { APP_THEME: 'truevegan', CUSTOM_COLORS: 'custom:#345A73,customBorder:#345A73,customText:#F0EEEC' },
    semantic: { APP_THEME: 'indigo', CUSTOM_COLORS: 'primary:#0f766e,brand:#0f766e', CUSTOM_COLORS_DARK: 'primary:#14b8a6,brandDark:#115e59' },
    invalid: { APP_THEME: 'nope', CUSTOM_COLORS: 'primary:not-a-color,custom:#345A73,bad key:#fff', CUSTOM_COLORS_LIGHT: 'background:#zzzzzz' },
};

// tamagui.config.ts compiles themes from resolveThemeInputs; the app resolves the
// same sources with resolveBranding. They must agree or a redundant runtime theme is registered.
describe('resolveThemeInputs agrees with resolveBranding', () => {
    test.each(Object.keys(CASES))('%s', (name) => {
        const sources = [brandingFromLegacyEnv((key) => CASES[name][key]), { schemaVersion: 1, colors: { dark: { surface: '#0b1120' } } }];
        const inputs = resolveThemeInputs(sources);
        const { branding } = resolveBranding(sources.map((config, index) => ({ name: `source-${index}`, config })));
        expect(inputs.preset).toBe(branding.preset);
        expect(inputs.colors).toEqual(branding.colors);
        expect(inputs.extra).toEqual(branding.extraColors);
    });
});

// A resolved font family must meet the same complete contract as the build-time
// config and web font registration, including when the app uses non-strict TS.
describe('resolved typography contract', () => {
    const body = { family: 'Test Body', faces: { '400': 'TestBody-Regular', '700': 'TestBody-Bold' } };
    const heading = { family: 'Test Heading', faces: { '600': 'TestHeading-Semibold' } };

    test('keeps complete body/heading families and a valid scale across source layers', () => {
        const configs = [
            { schemaVersion: 1, typography: { body, scale: 1.1 } },
            { schemaVersion: 1, typography: { heading } },
        ];
        const { branding } = resolveBranding(configs.map((config, index) => ({ name: String(index), config })));
        const typography: TypographyInput = branding.typography;
        expect(typography).toEqual({ body, heading, scale: 1.1 });
        expect(typography).toEqual(resolveTypographyInputs(configs));
    });

    test('keeps the lower valid family when an override is incomplete or invalid', () => {
        const configs = [
            { schemaVersion: 1, typography: { body, scale: 1.1 } },
            { schemaVersion: 1, typography: { body: { faces: { '400': 'Other-Regular' } }, scale: 2 } },
        ];
        const { branding, issues } = resolveBranding(configs.map((config, index) => ({ name: String(index), config })));
        const typography: TypographyInput = branding.typography;
        expect(typography).toEqual({ body, scale: 1.1 });
        expect(typography).toEqual(resolveTypographyInputs(configs));
        expect(issues.some((issue) => issue.path.startsWith('typography'))).toBe(true);
    });
});
