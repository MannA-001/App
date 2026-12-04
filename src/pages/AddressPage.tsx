import ActivityIndicator from '@components/ActivityIndicator';
import AddressForm from '@components/AddressForm';
import DelegateNoAccessWrapper from '@components/DelegateNoAccessWrapper';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';

import useGeographicalStateAndCountryFromRoute from '@hooks/useGeographicalStateAndCountryFromRoute';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';

import getAddressPartChange from '@libs/AddressUtils';
import {getCountryCode} from '@libs/CountryUtils';
import type {ForwardedFSClassProps} from '@libs/Fullstory/types';
import Navigation from '@libs/Navigation/Navigation';
import type {BackToParams} from '@libs/Navigation/types';

import type {FormOnyxValues} from '@src/components/Form/types';
import type {Country} from '@src/CONST';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import INPUT_IDS from '@src/types/form/HomeAddressForm';
import type {Address} from '@src/types/onyx/PrivatePersonalDetails';

import type {OnyxEntry} from 'react-native-onyx';

import React, {useState} from 'react';
import {View} from 'react-native';

type AddressPageProps = ForwardedFSClassProps & {
    /** User's private personal details */
    address?: Address;
    isLoadingApp: OnyxEntry<boolean>;
    /** Function to call when address form is submitted */
    updateAddress: (values: FormOnyxValues<typeof ONYXKEYS.FORMS.HOME_ADDRESS_FORM>) => void;
    title: string;

    /**
     * When true, the underlying AddressForm also requires the zip/postal code. Used by callers
     * that need a complete address (e.g. workspace addresses backing homeAndOffice exclusions).
     */
    shouldRequireZip?: boolean;

    defaultCountry?: Country;
} & BackToParams;

function AddressPage({title, address, updateAddress, isLoadingApp = true, backTo, defaultCountry, shouldRequireZip, forwardedFSClass}: AddressPageProps) {
    const styles = useThemeStyles();
    const {translate} = useLocalize();

    // Check if country is valid
    const {street} = address ?? {};
    const [street1, legacyStreet2] = street ? street.split('\n') : [undefined, undefined];
    // nullish coalescing cannot be used if explicit line 2 can be an empty string
    const street2 = address?.street2 || legacyStreet2;
    // Only the fields changed on this page (by the user or the URL) are kept, so saved data that loads later never overwrites them
    const [edits, setEdits] = useState<Pick<Address, 'country' | 'state' | 'city' | 'zip'> | undefined>();
    const currentCountry = edits ? edits.country : (address?.country ?? defaultCountry);
    const state = edits ? edits.state : address?.state;
    const city = edits ? edits.city : address?.city;
    const zipcode = edits ? edits.zip : address?.zip;

    // A US state in the URL implies the US, so the state selector that applies it is shown even when the saved country is elsewhere
    const {state: stateFromUrl, country: countryFromUrl} = useGeographicalStateAndCountryFromRoute();
    if (stateFromUrl && !countryFromUrl && currentCountry !== CONST.COUNTRY.US) {
        setEdits({country: CONST.COUNTRY.US, state: '', city: '', zip: ''});
    }

    const handleAddressChange = (value: unknown, key: unknown) => {
        const addressPartChange = getAddressPartChange(value, key);
        if (!addressPartChange) {
            return;
        }
        const {key: addressPartKey, value: addressPart} = addressPartChange;
        // Updaters build on earlier edits, because address autocomplete reports several fields in one event
        const current = {country: currentCountry, state, city, zip: zipcode};

        if (addressPartKey === INPUT_IDS.COUNTRY) {
            if (addressPart !== currentCountry) {
                setEdits({country: getCountryCode(addressPart) ?? '', state: '', city: '', zip: ''});
            } else {
                // Keep a ?country= value that matches the shown one, so a saved address that loads later can't replace it
                setEdits((previousEdits) => previousEdits ?? current);
            }
            return;
        }
        if (addressPartKey === INPUT_IDS.STATE) {
            setEdits((previousEdits) => ({...(previousEdits ?? current), state: addressPart, city: '', zip: ''}));
            return;
        }
        if (addressPartKey === INPUT_IDS.CITY) {
            setEdits((previousEdits) => ({...(previousEdits ?? current), city: addressPart, zip: ''}));
            return;
        }
        setEdits((previousEdits) => ({...(previousEdits ?? current), zip: addressPart}));
    };

    return (
        <ScreenWrapper
            enableEdgeToEdgeBottomSafeAreaPadding
            testID="AddressPage"
        >
            <DelegateNoAccessWrapper accessDeniedVariants={[CONST.DELEGATE.DENIED_ACCESS_VARIANTS.DELEGATE]}>
                <HeaderWithBackButton
                    title={title}
                    shouldShowBackButton
                    onBackButtonPress={() => Navigation.goBack(backTo)}
                />
                {isLoadingApp ? (
                    <View style={[styles.flex1, styles.fullScreenLoading]}>
                        <ActivityIndicator size={CONST.ACTIVITY_INDICATOR_SIZE.LARGE} />
                    </View>
                ) : (
                    <AddressForm
                        formID={ONYXKEYS.FORMS.HOME_ADDRESS_FORM}
                        onSubmit={updateAddress}
                        submitButtonText={translate('common.save')}
                        city={city}
                        country={currentCountry}
                        onAddressChanged={handleAddressChange}
                        state={state}
                        street1={street1}
                        street2={street2}
                        zip={zipcode}
                        shouldRequireZip={shouldRequireZip}
                        forwardedFSClass={forwardedFSClass}
                    />
                )}
            </DelegateNoAccessWrapper>
        </ScreenWrapper>
    );
}

export default AddressPage;
