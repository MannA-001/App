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

type TooltipSideInputs = {pointY: number; height: number; isShown: boolean};

/**
 * Whether the tooltip's side is picked again: when it opens, or a different point or content is hovered.
 * A scroll only moves the chart, so the side is kept and the tooltip slides under the toolbar instead of jumping below its point.
 */
function shouldPickTooltipSide(current: TooltipSideInputs, previous: TooltipSideInputs | null): boolean {
    'worklet';

    if (!current.isShown) {
        return false;
    }
    return !previous?.isShown || previous.pointY !== current.pointY || previous.height !== current.height;
}

export {getTooltipTopUnderToolbar, shouldPickTooltipSide, shouldShowTooltipBelowPoint};
