import {renderHook} from '@testing-library/react-native';

import useLoadPolicyDistanceRates from '@hooks/useLoadPolicyDistanceRates';
import useNetwork from '@hooks/useNetwork';

import {openDraftWorkspaceRequest} from '@libs/actions/Policy/Policy';

import CONST from '@src/CONST';
import type {Policy} from '@src/types/onyx';

jest.mock('@hooks/useNetwork', () => jest.fn(() => ({isOffline: false})));
jest.mock('@libs/actions/Policy/Policy', () => ({
    openDraftWorkspaceRequest: jest.fn(),
}));

const mockedUseNetwork = jest.mocked(useNetwork);
const mockedOpenDraftWorkspaceRequest = jest.mocked(openDraftWorkspaceRequest);

const distanceUnit: Policy['customUnits'] = {
    unitID: {
        customUnitID: 'unitID',
        name: CONST.CUSTOM_UNITS.NAME_DISTANCE,
        attributes: {unit: CONST.CUSTOM_UNITS.DISTANCE_UNIT_MILES},
        enabled: true,
        rates: {rateC: {customUnitRateID: 'rateC', rate: 76, enabled: true}},
    },
};

function makePolicy(id: string, customUnits?: Policy['customUnits']): Policy {
    return {
        id,
        name: id,
        type: CONST.POLICY.TYPE.TEAM,
        role: CONST.POLICY.ROLE.USER,
        owner: 'owner@example.com',
        outputCurrency: CONST.CURRENCY.USD,
        customUnits,
    };
}

describe('useLoadPolicyDistanceRates', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockedUseNetwork.mockReturnValue({isOffline: false});
    });

    it('loads distance rates once for an unloaded workspace when online', () => {
        // Given a distance expense moved to a workspace whose cached copy has no customUnits yet
        const unloadedPolicy = makePolicy('policyC', undefined);

        // When the hook renders while online and re-renders for the same policy
        const {rerender} = renderHook(({policy}: {policy: Policy}) => useLoadPolicyDistanceRates(policy, true, false), {
            initialProps: {policy: unloadedPolicy},
        });
        rerender({policy: makePolicy('policyC', undefined)});

        // Then OpenDraftWorkspaceRequest is dispatched once for that policy
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledTimes(1);
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledWith('policyC');
    });

    it('waits while offline and loads distance rates on reconnect', () => {
        // Given a distance expense moved offline to an unloaded workspace
        mockedUseNetwork.mockReturnValue({isOffline: true});
        const unloadedPolicy = makePolicy('policyC', undefined);

        // When the view renders while offline
        const {rerender} = renderHook(() => useLoadPolicyDistanceRates(unloadedPolicy, true, false));

        // Then no read is fired while offline (API.read would drop it)
        expect(mockedOpenDraftWorkspaceRequest).not.toHaveBeenCalled();

        // When connectivity returns
        mockedUseNetwork.mockReturnValue({isOffline: false});
        rerender({});

        // Then the workspace's distance rates are fetched
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledTimes(1);
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledWith('policyC');
    });

    it('retries on reconnect when a disconnect cut off the first read', () => {
        // Given an unloaded workspace whose read was sent online
        const unloadedPolicy = makePolicy('policyC', undefined);
        const {rerender} = renderHook(() => useLoadPolicyDistanceRates(unloadedPolicy, true, false));
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledTimes(1);

        // When the connection drops before the response and comes back, with customUnits still missing
        mockedUseNetwork.mockReturnValue({isOffline: true});
        rerender({});
        mockedUseNetwork.mock.lastCall?.[0]?.onReconnect?.();
        mockedUseNetwork.mockReturnValue({isOffline: false});
        rerender({});

        // Then the read is sent again, since the interrupted one never got a response
        expect(mockedOpenDraftWorkspaceRequest).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['the workspace already has customUnits', makePolicy('policyC', distanceUnit), true, false],
        ['the expense is not a distance request', makePolicy('policyC', undefined), false, false],
        ['the expense is a track expense', makePolicy('policyC', undefined), true, true],
        ['the policy is the fake policy', makePolicy(CONST.POLICY.ID_FAKE, undefined), true, false],
        // A P2P distance expense sits on the payee's personal policy, which never has customUnits; its rate is not a workspace rate
        ['the policy is a personal policy', {...makePolicy('personalPolicy', undefined), type: CONST.POLICY.TYPE.PERSONAL}, true, false],
    ])('does not request when %s', (_, policy, isDistanceRequest, isTrackExpense) => {
        // Given a state that does not need workspace distance rates fetched
        // When the hook renders
        renderHook(() => useLoadPolicyDistanceRates(policy, isDistanceRequest, isTrackExpense));

        // Then no request is sent
        expect(mockedOpenDraftWorkspaceRequest).not.toHaveBeenCalled();
    });
});
