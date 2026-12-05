import {TOOLTIP_BAR_GAP} from '@components/Charts/hooks';
import {getTooltipTopUnderToolbar, shouldShowTooltipBelowPoint} from '@components/Charts/utils/chartTooltipClipPlacement';

const TOOLBAR_BOTTOM = 120;
const HEIGHT = 40;
const WINDOW_BOTTOM = 800;

describe('chartTooltipClipPlacement', () => {
    it('shows the tooltip below a hovered point that sits right under the toolbar', () => {
        // Given a point at 130, just under the toolbar's bottom edge at 120, so a tooltip above it would start at 90
        const topAbove = 130 - HEIGHT;

        // When its side is picked on hover
        const isBelowPoint = shouldShowTooltipBelowPoint(topAbove, TOOLBAR_BOTTOM);

        // Then it flips below the point and is fully visible
        expect(isBelowPoint).toBe(true);
        expect(getTooltipTopUnderToolbar(topAbove, HEIGHT, isBelowPoint, WINDOW_BOTTOM)).toBe(130 + 2 * TOOLTIP_BAR_GAP);
    });

    it('keeps the tooltip above its point and lets it slide under the toolbar while the chart scrolls', () => {
        // Given a point well below the toolbar, so the tooltip was placed above it on hover
        const isBelowPoint = shouldShowTooltipBelowPoint(300 - HEIGHT, TOOLBAR_BOTTOM);
        expect(isBelowPoint).toBe(false);

        // When the chart scrolls up until the point is at 100 and the tooltip reaches past the top of the window
        const top = getTooltipTopUnderToolbar(100 - HEIGHT * 3, HEIGHT, isBelowPoint, WINDOW_BOTTOM);

        // Then the tooltip keeps its side with no top clamp, so the toolbar's clip hides it instead of it jumping back into view
        expect(top).toBe(-20);
    });

    it('keeps a tooltip shown below its point inside the bottom of the window', () => {
        // Given a tooltip picked to show below a point near the bottom of the window
        // When its top is computed
        const top = getTooltipTopUnderToolbar(WINDOW_BOTTOM - 10, HEIGHT, true, WINDOW_BOTTOM);

        // Then it is kept inside the window's bottom edge
        expect(top).toBe(WINDOW_BOTTOM - HEIGHT);
    });
});
