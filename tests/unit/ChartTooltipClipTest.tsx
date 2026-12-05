import type * as WebChartTooltipClipBoundaryModule from '@components/Charts/components/ChartTooltipClipBoundary/index';
import type * as WebChartTooltipPortalModule from '@components/Charts/components/ChartTooltipPortal/index';
import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import type {Root} from 'react-dom/client';

import React, {useContext} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

import createSharedValueMock from '../utils/createSharedValueMock';

// The jest preset resolves the native files, while these tests cover the web portal and boundary
const ChartTooltipClipBoundary = jest.requireActual<typeof WebChartTooltipClipBoundaryModule>('@components/Charts/components/ChartTooltipClipBoundary/index.tsx').default;
const ChartTooltipPortal = jest.requireActual<typeof WebChartTooltipPortalModule>('@components/Charts/components/ChartTooltipPortal/index.tsx').default;

// The real observer reads window bounds from the DOM. The mock reports a fixed edge, so the test controls where the content area starts.
const mockBoundsTop = 80;
jest.mock('@react-ng/bounds-observer', () => {
    const ReactModule = jest.requireActual<typeof React>('react');
    return {
        BoundsObserver: ({enabled, onBoundsChange, children}: {enabled: boolean; onBoundsChange: (bounds: {y: number}) => void; children: React.ReactNode}) => {
            // A layout effect, so the reported edge lands inside the synchronous render below
            ReactModule.useLayoutEffect(() => {
                if (!enabled) {
                    return;
                }
                onBoundsChange({y: mockBoundsTop});
            }, [enabled, onBoundsChange]);
            return children;
        },
    };
});

let container: HTMLDivElement;
let root: Root;

function renderInDOM(element: React.ReactElement) {
    flushSync(() => {
        root.render(element);
    });
}

/** Writes the clip edge the boundary provides into the DOM, so the test can read it */
function ClipTopProbe() {
    const clipTop = useContext(ChartTooltipClipTopContext);
    return <span data-testid="clip-top">{clipTop === undefined ? 'none' : String(clipTop)}</span>;
}

function getClipTop() {
    return document.querySelector('[data-testid="clip-top"]')?.textContent;
}

describe('Chart tooltip clipping under a fixed toolbar', () => {
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        root.unmount();
        container.remove();
        document.body.innerHTML = '';
    });

    describe('ChartTooltipPortal (web)', () => {
        it('renders the tooltip straight into body when no toolbar clips it', () => {
            // Given a chart that is not under a fixed toolbar, so no clip edge is provided
            // When its tooltip renders through the portal
            renderInDOM(
                <ChartTooltipPortal>
                    <div data-testid="tooltip">Tooltip</div>
                </ChartTooltipPortal>,
            );

            // Then it is a direct child of body, exactly as before the change
            expect(document.querySelector('[data-testid="tooltip"]')?.parentElement).toBe(document.body);
        });

        it('wraps the tooltip in a layer that hides everything above the toolbar edge', () => {
            // Given a chart under a fixed toolbar whose bottom edge is 120px from the top of the window
            // When its tooltip renders through the portal
            renderInDOM(
                <ChartTooltipClipTopContext.Provider value={120}>
                    <ChartTooltipPortal>
                        <div data-testid="tooltip">Tooltip</div>
                    </ChartTooltipPortal>
                </ChartTooltipClipTopContext.Provider>,
            );

            // Then it stays on body in window coordinates, inside a layer that cuts it at the toolbar edge and lets clicks reach the toolbar
            const layer = document.querySelector<HTMLElement>('[data-testid="tooltip"]')?.parentElement;
            expect(layer?.parentElement).toBe(document.body);
            expect(layer?.style.clipPath).toBe('inset(120px 0 0)');
            expect(layer?.style.pointerEvents).toBe('none');
            expect(layer?.style.position).toBe('fixed');
        });
    });

    describe('ChartTooltipClipBoundary (web)', () => {
        it('provides the top edge of the content area as the clip edge', () => {
            // Given the Insights or wide Spend content area, which starts right below the fixed controls
            // When the boundary measures where it starts
            renderInDOM(
                <ChartTooltipClipBoundary enabled>
                    <ClipTopProbe />
                </ChartTooltipClipBoundary>,
            );

            // Then charts inside it are clipped at that edge
            expect(getClipTop()).toBe(String(mockBoundsTop));
        });

        it('clips below a header that floats over the top of the area', () => {
            // Given the narrow Spend chart, whose filter header floats over the top 56px of the scroll area
            // When the boundary measures where the area starts
            renderInDOM(
                <ChartTooltipClipBoundary
                    enabled
                    topInset={56}
                >
                    <ClipTopProbe />
                </ChartTooltipClipBoundary>,
            );

            // Then the clip edge is the bottom of that header, not the top of the area under it
            expect(getClipTop()).toBe(String(mockBoundsTop + 56));
        });

        it('moves the clip edge up with a floating header that slid out of view', () => {
            // Given the narrow Spend chart after a scroll, where its 164px floating header has slid all the way up
            // When the boundary measures where the area starts
            renderInDOM(
                <ChartTooltipClipBoundary
                    enabled
                    topInset={164}
                    topInsetShift={createSharedValueMock(-164)}
                >
                    <ClipTopProbe />
                </ChartTooltipClipBoundary>,
            );

            // Then tooltips are only clipped at the top of the area, so they stay visible where the header used to be
            expect(getClipTop()).toBe(String(mockBoundsTop));
        });

        it('provides no clip edge when disabled', () => {
            // Given a boundary that is turned off
            // When charts inside it render
            renderInDOM(
                <ChartTooltipClipBoundary enabled={false}>
                    <ClipTopProbe />
                </ChartTooltipClipBoundary>,
            );

            // Then their tooltips keep today's unclipped behavior
            expect(getClipTop()).toBe('none');
        });
    });
});
