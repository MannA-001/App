import {TOOLTIP_BAR_GAP} from '@components/Charts/hooks';

/** Whether a tooltip placed above its point would start under the toolbar's bottom edge, so it shows below the point instead */
function shouldShowTooltipBelowPoint(topAbove: number, clipTop: number): boolean {
    'worklet';

    return topAbove < clipTop;
}

/** Window top of a tooltip under a toolbar: no top clamp, so it can slide under the toolbar while its chart scrolls */
function getTooltipTopUnderToolbar(topAbove: number, height: number, isBelowPoint: boolean, maxBottom: number): number {
    'worklet';

    return Math.min(maxBottom - height, isBelowPoint ? topAbove + height + 2 * TOOLTIP_BAR_GAP : topAbove);
}

export {getTooltipTopUnderToolbar, shouldShowTooltipBelowPoint};
