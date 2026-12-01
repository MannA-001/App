/** Keeps the Insights dashboard totals current when an expense changes while the dashboard is on screen. */
import {render} from '@testing-library/react-native';

import MockText from '@components/Text';

import {getInsights} from '@libs/actions/Insights';

import * as dashboardSpecs from '@pages/Insights/dashboardSpecs';
import InsightsDashboard from '@pages/Insights/InsightsDashboard';

import CONST from '@src/CONST';
import type ONYXKEYS from '@src/ONYXKEYS';

import type * as NativeNavigation from '@react-navigation/native';
import type {ScrollViewProps, View as NativeView} from 'react-native';

import React from 'react';

let mockSpendDataSignature = {expenses: 0, cardExpenses: 0};

jest.mock('@libs/actions/Insights', () => ({getInsights: jest.fn()}));
jest.mock('@components/ScreenWrapper', () => jest.requireActual<{View: typeof NativeView}>('react-native').View);
jest.mock('@components/ScrollView', () => jest.requireActual<{ScrollView: React.ComponentType<ScrollViewProps>}>('react-native').ScrollView);
jest.mock('@components/Navigation/TopBar', () => () => <MockText>Insights header</MockText>);
jest.mock('@components/Navigation/TabBarBottomContent/TabRootScrollViewMarker', () => jest.requireActual<{View: typeof NativeView}>('react-native').View);
jest.mock('@components/Navigation/TabBarBottomContent/useTabRootScreenWrapperProps', () => () => ({}));
jest.mock('@components/Navigation/TabBarBottomContent/useTabRootScrollProps', () => (contentContainerStyle: unknown) => ({contentContainerStyle}));
jest.mock('@hooks/useCurrentUserPersonalDetails', () => () => ({}));
jest.mock('@hooks/useIsTabVisible', () => () => true);
jest.mock('@hooks/useLocalize', () => () => ({translate: (key: string) => key, numberFormat: String}));
jest.mock('@hooks/useMultipleSnapshots', () => () => ({}));
jest.mock('@hooks/useNetwork', () => () => ({isOffline: false}));
jest.mock('@hooks/useOnyx', () => (key: string) => {
    const {default: MOCK_ONYXKEYS} = jest.requireActual<{default: typeof ONYXKEYS}>('@src/ONYXKEYS');
    if (key === MOCK_ONYXKEYS.COLLECTION.POLICY) {
        return [{}];
    }
    if (key === MOCK_ONYXKEYS.DERIVED.SPEND_DATA_SIGNATURE) {
        return [mockSpendDataSignature];
    }
    return [undefined];
});
jest.mock('@hooks/usePermissions', () => () => ({isBetaEnabled: () => false}));
jest.mock('@hooks/useScrollEventEmitter', () => () => jest.fn());
jest.mock('@react-navigation/native', () => ({
    ...jest.requireActual<typeof NativeNavigation>('@react-navigation/native'),
    useIsFocused: () => true,
}));
jest.mock('@pages/Insights/charts/InsightsChartWidget', () => () => <MockText>Chart</MockText>);
jest.mock('@pages/Insights/controls/InsightsPageControls', () => () => <MockText>Page controls</MockText>);
jest.mock('@pages/Insights/InsightsTabSelector', () => () => <MockText>Dashboard tabs</MockText>);
jest.mock('@pages/Insights/states/InsightsEmptyState', () => () => <MockText>No chart data</MockText>);
jest.mock('@pages/Insights/states/InsightsUpsellState', () => () => <MockText>Upgrade</MockText>);
jest.mock('@pages/Insights/useInsightsFilters', () => () => ({filters: {policyIDs: [], date: {preset: 'this-month'}}}));
jest.mock('@pages/Insights/useInsightsExport', () => () => ({}));

function getDashboard() {
    return (
        <InsightsDashboard
            dashboardID={CONST.INSIGHTS.DASHBOARD.SPEND}
            accessibleDashboards={[CONST.INSIGHTS.DASHBOARD.SPEND]}
        />
    );
}

describe('Insights dashboard refresh', () => {
    beforeEach(() => {
        mockSpendDataSignature = {expenses: 0, cardExpenses: 0};
        jest.mocked(getInsights).mockClear();
        jest.spyOn(dashboardSpecs, 'shouldUpsellControlPlan').mockReturnValue(false);
    });

    afterEach(() => jest.restoreAllMocks());

    it('fetches the dashboard again when an expense changes while it is on screen', () => {
        // Given a focused dashboard that fetched its charts on open
        const {rerender} = render(getDashboard());
        expect(getInsights).toHaveBeenCalledTimes(1);

        // When an expense is deleted after its RHP closed, which moves the spend signature
        mockSpendDataSignature = {expenses: 1, cardExpenses: 0};
        rerender(getDashboard());

        // Then the charts are fetched again, so their totals leave out the deleted expense
        expect(getInsights).toHaveBeenCalledTimes(2);
    });

    it('does not fetch again when nothing behind the charts changed', () => {
        // Given a focused dashboard that fetched its charts on open
        const {rerender} = render(getDashboard());

        // When it renders again with the same expenses
        rerender(getDashboard());

        // Then no extra request is sent
        expect(getInsights).toHaveBeenCalledTimes(1);
    });
});
