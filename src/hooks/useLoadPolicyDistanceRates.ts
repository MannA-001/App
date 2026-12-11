import {openDraftWorkspaceRequest} from '@libs/actions/Policy/Policy';
import {isGroupPolicy} from '@libs/PolicyUtils';

import CONST from '@src/CONST';
import type {Policy} from '@src/types/onyx';

import type {OnyxEntry} from 'react-native-onyx';

import {useEffect, useRef} from 'react';

import useNetwork from './useNetwork';

/**
 * Loads a workspace's expense settings (including distance rates) when a distance expense is viewed
 * on a workspace whose cached copy has no `customUnits` yet — for example after a fast Save or
 * reconnecting from an offline workspace move.
 */
function useLoadPolicyDistanceRates(policy: OnyxEntry<Policy>, isDistanceRequest: boolean, isTrackExpense: boolean) {
    const requestedPolicyIDRef = useRef<string | undefined>(undefined);
    const {isOffline} = useNetwork({
        // A read cut off by the disconnect never gets a response, so let the effect send it again
        onReconnect: () => {
            requestedPolicyIDRef.current = undefined;
        },
    });
    const policyID = policy?.id;
    const hasCustomUnits = !!policy?.customUnits;
    // Only workspaces own distance rates; a P2P expense's personal policy never has them
    const isWorkspace = isGroupPolicy(policy);

    useEffect(() => {
        if (
            isOffline ||
            !isDistanceRequest ||
            isTrackExpense ||
            !isWorkspace ||
            !policyID ||
            policyID === CONST.POLICY.ID_FAKE ||
            hasCustomUnits ||
            requestedPolicyIDRef.current === policyID
        ) {
            return;
        }
        requestedPolicyIDRef.current = policyID;
        openDraftWorkspaceRequest(policyID);
    }, [isOffline, isDistanceRequest, isTrackExpense, isWorkspace, policyID, hasCustomUnits]);
}

export default useLoadPolicyDistanceRates;
