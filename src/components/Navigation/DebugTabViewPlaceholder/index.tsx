import DebugTabView from '@components/Navigation/DebugTabView';
import NAVIGATION_TABS from '@components/Navigation/NavigationTabBar/NAVIGATION_TABS';
import {NavigatorTabBarVisibleContext} from '@components/Navigation/TabBarBottomContent/NavigatorTabBarVisibilityProvider';

import useOnyx from '@hooks/useOnyx';
import useResponsiveLayout from '@hooks/useResponsiveLayout';

import ONYXKEYS from '@src/ONYXKEYS';

import React, {useContext} from 'react';

import type DebugTabViewPlaceholderProps from './types';

/**
 * On narrow web the Account and Inbox sidebars are fixed to the viewport, so unlike screens laid out in the tab scene,
 * they don't shrink when the debug banner is drawn above the tab bar. On wide web the Inbox banner is drawn over the
 * bottom of the Inbox sidebar in the same way. An invisible copy of the banner keeps its space, at its real height and
 * only while the navigator draws the banner, so the end of the list and its scroll bar stay above the banner.
 */
function DebugTabViewPlaceholder({selectedTab}: DebugTabViewPlaceholderProps) {
    const {shouldUseNarrowLayout} = useResponsiveLayout();
    const [isDebugModeEnabled] = useOnyx(ONYXKEYS.IS_DEBUG_MODE_ENABLED);
    const isNavigatorTabBarVisible = useContext(NavigatorTabBarVisibleContext);

    // On wide layouts the Account banner sits at the top of its sidebar, so only the Inbox banner covers the end of a list
    const isBannerOverSidebarEnd = shouldUseNarrowLayout || selectedTab === NAVIGATION_TABS.INBOX;

    if (!isBannerOverSidebarEnd || !isDebugModeEnabled || !isNavigatorTabBarVisible) {
        return null;
    }

    return (
        <DebugTabView
            selectedTab={selectedTab}
            isPlaceholder
        />
    );
}

export default DebugTabViewPlaceholder;
