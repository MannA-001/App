import {cleanup, render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import DebugTabView from '@components/Navigation/DebugTabView';
import type * as WebDebugTabViewPlaceholderModule from '@components/Navigation/DebugTabViewPlaceholder/index';
import NAVIGATION_TABS from '@components/Navigation/NavigationTabBar/NAVIGATION_TABS';
import {NavigatorTabBarVisibleContext} from '@components/Navigation/TabBarBottomContent/NavigatorTabBarVisibilityProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useRootNavigationState from '@hooks/useRootNavigationState';
import {SidebarOrderedReportsContextProvider} from '@hooks/useSidebarOrderedReports';
import useSidePanelDisplayStatus from '@hooks/useSidePanelDisplayStatus';

import type Navigation from '@libs/Navigation/Navigation';
import navigationRef from '@libs/Navigation/navigationRef';

import variables from '@styles/variables';

import initOnyxDerivedValues from '@userActions/OnyxDerived';

import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';

import type {NavigationState} from '@react-navigation/native';

import {NavigationContainer} from '@react-navigation/native';
import React from 'react';
import Onyx from 'react-native-onyx';

import createMock from '../utils/createMock';

// Configurable per-test: simulates which tab is currently focused inside TAB_NAVIGATOR.
jest.mock('@hooks/useRootNavigationState', () => ({
    __esModule: true,
    default: jest.fn(),
}));

const setMockFocusedTab = (tabName: string) => {
    // Keep this partial runtime fixture tied to the production NavigationState
    // contract while preserving the selected route values.
    jest.mocked(useRootNavigationState).mockImplementation((selector) =>
        selector(
            createMock<NavigationState>({
                routes: [{name: NAVIGATORS.TAB_NAVIGATOR, state: {routes: [{name: tabName, params: {}}], index: 0}}],
                index: 0,
            }),
        ),
    );
};

// Mock useResponsiveLayout so layout mode can be overridden per-test
jest.mock('@hooks/useResponsiveLayout', () => ({
    __esModule: true,
    default: jest.fn(),
}));

jest.mock('@hooks/useSidePanelDisplayStatus', () => ({
    __esModule: true,
    default: jest.fn(() => ({shouldHideSidePanel: true})),
}));

jest.mock('@hooks/useWindowDimensions', () => jest.fn(() => ({windowWidth: 1280})));

// Mock useNavigationState to avoid "Couldn't get the navigation state" error from child components
jest.mock('@react-navigation/native', () => {
    const actualNav = jest.requireActual<typeof Navigation>('@react-navigation/native');
    return {
        ...actualNav,
        useNavigationState: () => ({
            routes: [],
        }),
    };
});

jest.mock('@hooks/useRestoreWorkspacesTabOnNavigate', () => jest.fn(() => jest.fn()));

const DebugTabViewPlaceholder = jest.requireActual<typeof WebDebugTabViewPlaceholderModule>('../../src/components/Navigation/DebugTabViewPlaceholder/index.tsx').default;

// Helper function to render with proper navigation setup
const renderWithNavigation = (component: React.ReactElement) => {
    return render(
        <ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider, SidebarOrderedReportsContextProvider]}>
            <NavigationContainer
                ref={navigationRef}
                onReady={() => {
                    // Navigation is ready, but we still need to handle the timing issue
                }}
            >
                {component}
            </NavigationContainer>
        </ComposeProviders>,
    );
};

describe('DebugTabView', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        initOnyxDerivedValues();
        Onyx.set(ONYXKEYS.NVP_PREFERRED_LOCALE, CONST.LOCALES.EN);
    });
    beforeEach(() => {
        Onyx.clear([ONYXKEYS.NVP_PREFERRED_LOCALE]);
        jest.mocked(useResponsiveLayout).mockReturnValue(createMock<ReturnType<typeof useResponsiveLayout>>({shouldUseNarrowLayout: true}));
    });

    afterEach(async () => {
        cleanup();
        jest.clearAllMocks();
        await Onyx.clear();
    });
    describe('Inbox tab', () => {
        describe('Debug mode enabled', () => {
            beforeEach(() => {
                setMockFocusedTab(NAVIGATORS.REPORTS_SPLIT_NAVIGATOR);
                Onyx.set(ONYXKEYS.IS_DEBUG_MODE_ENABLED, true);
            });
            describe('Has GBR', () => {
                it('renders DebugTabView', async () => {
                    await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}1`, {
                        reportID: '1',
                        reportName: 'My first report',
                        chatType: CONST.REPORT.CHAT_TYPE.SELF_DM,
                        type: CONST.REPORT.TYPE.CHAT,
                        hasOutstandingChildTask: true,
                        lastMessageText: 'Hello world!',
                    });

                    renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.INBOX} />);

                    expect(await screen.findByTestId('DebugTabView')).toBeOnTheScreen();
                });
            });
            describe('Has RBR', () => {
                it('renders DebugTabView', async () => {
                    await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}1`, {
                        reportID: '1',
                        reportName: 'My first report',
                        chatType: CONST.REPORT.CHAT_TYPE.SELF_DM,
                        type: CONST.REPORT.TYPE.CHAT,
                        errorFields: {
                            error: {
                                message: 'Some error occurred!',
                            },
                        },
                        lastMessageText: 'Hello world!',
                    });

                    renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.INBOX} />);

                    expect(await screen.findByTestId('DebugTabView')).toBeOnTheScreen();
                });
            });
        });
    });
    describe('Settings tab', () => {
        describe('Debug mode enabled', () => {
            beforeEach(() => {
                setMockFocusedTab(NAVIGATORS.SETTINGS_SPLIT_NAVIGATOR);
                Onyx.set(ONYXKEYS.IS_DEBUG_MODE_ENABLED, true);
            });
            describe('Has GBR', () => {
                it('renders DebugTabView', async () => {
                    await Onyx.multiSet({
                        [ONYXKEYS.SESSION]: {
                            email: 'foo@bar.com',
                        },
                        [ONYXKEYS.LOGINS]: {
                            // eslint-disable-next-line @typescript-eslint/naming-convention
                            '1_john.doe@mail.com': {
                                partnerID: 1,
                                partnerUserID: 'john.doe@mail.com',
                                validatedDate: undefined,
                            },
                        },
                    });

                    renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.SETTINGS} />);

                    expect(await screen.findByTestId('DebugTabView')).toBeOnTheScreen();
                });
            });
            describe('Has RBR', () => {
                it('renders DebugTabView', async () => {
                    await Onyx.set(ONYXKEYS.LOGINS, {
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        '1_foo@bar.com': {
                            partnerID: 1,
                            partnerUserID: 'foo@bar.com',
                            errorFields: {
                                addedLogin: {
                                    message: 'Partner name is missing!',
                                },
                            },
                        },
                    });

                    renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.SETTINGS} />);

                    expect(await screen.findByTestId('DebugTabView')).toBeOnTheScreen();
                });

                it('renders a hidden placeholder without the banner test IDs', async () => {
                    // Given a login error, so the Settings banner has a message to show
                    await Onyx.set(ONYXKEYS.LOGINS, {
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        '1_foo@bar.com': {
                            partnerID: 1,
                            partnerUserID: 'foo@bar.com',
                            errorFields: {
                                addedLogin: {
                                    message: 'Partner name is missing!',
                                },
                            },
                        },
                    });

                    // When the banner is rendered as the placeholder the Account page uses to keep the banner's space
                    renderWithNavigation(
                        <DebugTabView
                            selectedTab={NAVIGATION_TABS.SETTINGS}
                            isPlaceholder
                        />,
                    );

                    // Then it takes the banner's space but stays hidden, and doesn't add a second element with the banner's test IDs
                    expect(await screen.findByText("There's a problem with a contact method", {includeHiddenElements: true})).toBeTruthy();
                    expect(screen.queryByTestId('DebugTabView', {includeHiddenElements: true})).toBeNull();
                    expect(screen.queryByTestId('DebugTabViewContainer', {includeHiddenElements: true})).toBeNull();
                });

                it('keeps the banner space only while the navigator draws the banner', async () => {
                    // Given a login error, so the Settings banner has a message to show
                    await Onyx.set(ONYXKEYS.LOGINS, {
                        // eslint-disable-next-line @typescript-eslint/naming-convention
                        '1_foo@bar.com': {
                            partnerID: 1,
                            partnerUserID: 'foo@bar.com',
                            errorFields: {
                                addedLogin: {
                                    message: 'Partner name is missing!',
                                },
                            },
                        },
                    });

                    // When the navigator hides its tab bar, as it does during the back transition or behind a blocking view
                    const {rerender} = renderWithNavigation(
                        <NavigatorTabBarVisibleContext.Provider value={false}>
                            <DebugTabViewPlaceholder selectedTab={NAVIGATION_TABS.SETTINGS} />
                        </NavigatorTabBarVisibleContext.Provider>,
                    );

                    // Then the placeholder doesn't reserve space, since the real banner is hidden too
                    expect(screen.queryByText("There's a problem with a contact method", {includeHiddenElements: true})).toBeNull();

                    // When the navigator shows its tab bar and the banner again
                    rerender(
                        <ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider, SidebarOrderedReportsContextProvider]}>
                            <NavigationContainer ref={navigationRef}>
                                <NavigatorTabBarVisibleContext.Provider value>
                                    <DebugTabViewPlaceholder selectedTab={NAVIGATION_TABS.SETTINGS} />
                                </NavigatorTabBarVisibleContext.Provider>
                            </NavigationContainer>
                        </ComposeProviders>,
                    );

                    // Then the placeholder takes the banner's space again
                    expect(await screen.findByText("There's a problem with a contact method", {includeHiddenElements: true})).toBeTruthy();
                });
            });
        });
    });

    describe('Wide layout', () => {
        beforeEach(() => {
            jest.mocked(useResponsiveLayout).mockReturnValue(
                createMock<ReturnType<typeof useResponsiveLayout>>({
                    shouldUseNarrowLayout: false,
                    isExtraLargeScreenWidth: false,
                }),
            );
            jest.mocked(useSidePanelDisplayStatus).mockReturnValue(
                createMock<ReturnType<typeof useSidePanelDisplayStatus>>({
                    shouldHideSidePanel: true,
                }),
            );
            Onyx.set(ONYXKEYS.IS_DEBUG_MODE_ENABLED, true);
            Onyx.set(ONYXKEYS.LOGINS, {
                // eslint-disable-next-line @typescript-eslint/naming-convention
                '1_foo@bar.com': {
                    partnerID: 1,
                    partnerUserID: 'foo@bar.com',
                    errorFields: {
                        addedLogin: {
                            message: 'Partner name is missing!',
                        },
                    },
                },
            });
        });

        it('positions at sidebar width for settings tab', async () => {
            setMockFocusedTab(NAVIGATORS.SETTINGS_SPLIT_NAVIGATOR);

            renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.SETTINGS} />);

            const container = await screen.findByTestId('DebugTabViewContainer');
            expect(container.props.pointerEvents).toBe('box-none');
            const style: unknown = container.props.style;
            if (!Array.isArray(style)) {
                throw new Error('Expected DebugTabViewContainer style to be an array.');
            }
            expect(style.at(0)).toEqual(
                expect.objectContaining({
                    top: 0,
                    left: variables.navigationTabBarSize,
                    width: variables.sideBarWithLHBWidth - variables.cropBorderWidth,
                }),
            );
        });

        it('positions at full width for workspaces tab', async () => {
            setMockFocusedTab(SCREENS.WORKSPACES_LIST);

            renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.WORKSPACES} />);

            const container = await screen.findByTestId('DebugTabViewContainer');
            expect(container.props.pointerEvents).toBe('box-none');
            const style: unknown = container.props.style;
            if (!Array.isArray(style)) {
                throw new Error('Expected DebugTabViewContainer style to be an array.');
            }
            expect(style.at(0)).toEqual(
                expect.objectContaining({
                    bottom: 0,
                    left: variables.navigationTabBarSize,
                    width: 1280 - variables.navigationTabBarSize,
                }),
            );
        });

        it('positions at full width for domains tab', async () => {
            setMockFocusedTab(SCREENS.DOMAINS_LIST);

            renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.WORKSPACES} />);

            const container = await screen.findByTestId('DebugTabViewContainer');
            const style: unknown = container.props.style;
            if (!Array.isArray(style)) {
                throw new Error('Expected DebugTabViewContainer style to be an array.');
            }
            expect(style.at(0)).toEqual(
                expect.objectContaining({
                    bottom: 0,
                    left: variables.navigationTabBarSize,
                    width: 1280 - variables.navigationTabBarSize,
                }),
            );
        });

        it('keeps the Inbox banner space at the end of the Inbox sidebar', async () => {
            // Given a report with an error, so the Inbox banner is drawn over the bottom of the wide Inbox sidebar
            setMockFocusedTab(NAVIGATORS.REPORTS_SPLIT_NAVIGATOR);
            await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}1`, {
                reportID: '1',
                reportName: 'My first report',
                chatType: CONST.REPORT.CHAT_TYPE.SELF_DM,
                type: CONST.REPORT.TYPE.CHAT,
                errorFields: {
                    error: {
                        message: 'Some error occurred!',
                    },
                },
                lastMessageText: 'Hello world!',
            });

            // When the Inbox sidebar renders its placeholder while the navigator draws the banner
            renderWithNavigation(
                <NavigatorTabBarVisibleContext.Provider value>
                    <DebugTabViewPlaceholder selectedTab={NAVIGATION_TABS.INBOX} />
                </NavigatorTabBarVisibleContext.Provider>,
            );

            // Then a hidden copy of the banner takes its space in the sidebar's layout, so the list and its scroll bar end above the banner
            const placeholderText = await screen.findByText("There's a report with errors", {includeHiddenElements: true});
            let node: typeof placeholderText | null = placeholderText;
            while (node && node.props['aria-hidden'] !== true) {
                node = node.parent;
            }
            const placeholderStyle: unknown = node?.props.style;
            if (!Array.isArray(placeholderStyle)) {
                throw new Error('Expected the placeholder style to be an array.');
            }
            expect(placeholderStyle).not.toContainEqual(expect.objectContaining({position: 'absolute'}));
            expect(placeholderStyle).not.toContainEqual(expect.objectContaining({bottom: 0}));
        });

        it('keeps no space at the end of the Account sidebar, where the banner is at the top', async () => {
            // Given a login error, so the Account banner is drawn at the top of the wide Account sidebar
            setMockFocusedTab(NAVIGATORS.SETTINGS_SPLIT_NAVIGATOR);

            // When the Account sidebar renders its placeholder while the navigator draws the banner
            renderWithNavigation(
                <NavigatorTabBarVisibleContext.Provider value>
                    <DebugTabViewPlaceholder selectedTab={NAVIGATION_TABS.SETTINGS} />
                </NavigatorTabBarVisibleContext.Provider>,
            );

            // Then nothing is reserved at the end of the list, since the banner doesn't cover it
            await Promise.resolve();
            expect(screen.queryByText("There's a problem with a contact method", {includeHiddenElements: true})).toBeNull();
        });

        it('excludes side panel width when Concierge is open on the workspaces root', async () => {
            jest.mocked(useResponsiveLayout).mockReturnValue(
                createMock<ReturnType<typeof useResponsiveLayout>>({
                    shouldUseNarrowLayout: false,
                    isExtraLargeScreenWidth: true,
                }),
            );
            jest.mocked(useSidePanelDisplayStatus).mockReturnValue(
                createMock<ReturnType<typeof useSidePanelDisplayStatus>>({
                    shouldHideSidePanel: false,
                }),
            );
            setMockFocusedTab(SCREENS.WORKSPACES_LIST);

            renderWithNavigation(<DebugTabView selectedTab={NAVIGATION_TABS.WORKSPACES} />);

            const container = await screen.findByTestId('DebugTabViewContainer');
            const style: unknown = container.props.style;
            if (!Array.isArray(style)) {
                throw new Error('Expected DebugTabViewContainer style to be an array.');
            }
            expect(style.at(0)).toEqual(
                expect.objectContaining({
                    bottom: 0,
                    left: variables.navigationTabBarSize,
                    width: 1280 - variables.navigationTabBarSize - variables.sidePanelWidth,
                }),
            );
        });
    });
});
