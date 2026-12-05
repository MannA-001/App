import {TOOLTIP_BAR_GAP} from '@components/Charts/hooks';
import {getTooltipTopUnderToolbar, shouldPickTooltipSide, shouldShowTooltipBelowPoint} from '@components/Charts/utils/chartTooltipClipPlacement';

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

    describe('shouldPickTooltipSide', () => {
        const shown = {pointY: 200, height: HEIGHT, isShown: true};

        it('keeps the side while the chart scrolls, so the tooltip slides under the toolbar instead of jumping below its point', () => {
            // Given a tooltip already shown for a point
            // When the chart scrolls, which moves the chart but not the point inside it
            // Then the side is not picked again
            expect(shouldPickTooltipSide(shown, shown)).toBe(false);
        });

        it('picks the side again when the tooltip opens, even for the point hovered last time', () => {
            // Given the same point was hovered before the chart scrolled, and the tooltip was hidden in between
            // When it is hovered again and the tooltip opens
            // Then the side is picked again from where the point is now
            expect(shouldPickTooltipSide(shown, {...shown, isShown: false})).toBe(true);
            expect(shouldPickTooltipSide(shown, null)).toBe(true);
        });

        it('picks the side again for a different point or content, and never while hidden', () => {
            // Given a shown tooltip
            // When another point is hovered, or the content changes height
            // Then the side is picked again, but not while the tooltip is hidden
            expect(shouldPickTooltipSide({...shown, pointY: 260}, shown)).toBe(true);
            expect(shouldPickTooltipSide({...shown, height: HEIGHT + 20}, shown)).toBe(true);
            expect(shouldPickTooltipSide({...shown, isShown: false}, shown)).toBe(false);
        });
    });
});
