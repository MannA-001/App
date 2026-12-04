import {act, render} from '@testing-library/react-native';

import AddressForm from '@components/AddressForm';

import useGeographicalStateAndCountryFromRoute from '@hooks/useGeographicalStateAndCountryFromRoute';

import AddressPage from '@pages/AddressPage';

import CONST from '@src/CONST';
import type {Address} from '@src/types/onyx/PrivatePersonalDetails';

import React from 'react';

jest.mock('@components/AddressForm', () => jest.fn(() => null));
jest.mock(
    '@components/ScreenWrapper',
    () =>
        ({children}: {children: React.ReactNode}) =>
            children,
);
jest.mock(
    '@components/DelegateNoAccessWrapper',
    () =>
        ({children}: {children: React.ReactNode}) =>
            children,
);
jest.mock('@components/HeaderWithBackButton', () => () => null);
jest.mock('@hooks/useGeographicalStateAndCountryFromRoute', () => jest.fn(() => ({})));
jest.mock('@hooks/useLocalize', () => jest.fn(() => ({translate: (key: string) => key})));
jest.mock('@hooks/useThemeStyles', () => jest.fn(() => ({})));

const form = jest.mocked(AddressForm);
const route = jest.mocked(useGeographicalStateAndCountryFromRoute);

const INDIA: Address = {street: '42 MG Road', city: 'Bengaluru', state: 'Karnataka', zip: '560001', country: 'IN'};
const CALIFORNIA: Address = {street: '1 Main St', city: 'Los Angeles', state: 'CA', zip: '90001', country: CONST.COUNTRY.US};

function renderPage(address?: Address) {
    return render(
        <AddressPage
            title="Address"
            address={address}
            isLoadingApp={false}
            updateAddress={() => {}}
        />,
    );
}

/** The address the form currently shows */
function shownAddress() {
    const props = form.mock.calls.at(-1)?.[0];
    return {country: props?.country, state: props?.state, city: props?.city, zip: props?.zip};
}

/** Changes a field the way the form's inputs do, including StateSelector applying `?state=` */
function changeField(value: string, inputID: string) {
    act(() => form.mock.calls.at(-1)?.[0].onAddressChanged?.(value, inputID));
}

describe('AddressPage', () => {
    beforeEach(() => {
        form.mockClear();
        route.mockReturnValue({});
    });

    it('switches a saved non-US address to the US for a ?state= link, so the state selector can apply it', () => {
        // Given a saved address in India, where the form shows a text field instead of the US state selector
        // When the page opens with ?state=MO
        route.mockReturnValue({state: 'MO'});
        renderPage(INDIA);

        // Then the form switches to the US with the old state, city and zip cleared, so StateSelector mounts and applies Missouri
        expect(shownAddress()).toEqual({country: CONST.COUNTRY.US, state: '', city: '', zip: ''});
    });

    it('keeps the state from the URL when the saved address loads afterwards', () => {
        // Given the page opened with ?state=MO before the saved address has loaded, and StateSelector applying it
        const {rerender} = renderPage();
        changeField('MO', 'state');

        // When the saved California address arrives
        rerender(
            <AddressPage
                title="Address"
                address={CALIFORNIA}
                isLoadingApp={false}
                updateAddress={() => {}}
            />,
        );

        // Then Missouri is still shown instead of being overwritten by the saved state
        expect(shownAddress().state).toBe('MO');
    });

    it('ignores a US state when the URL names another country', () => {
        // Given a link that names Canada and a US state together
        // When the page opens on a saved address in India
        route.mockReturnValue({state: 'MO', country: 'CA'});
        renderPage(INDIA);

        // Then the page does not force the US, and CountrySelector applies Canada as before
        expect(shownAddress().country).toBe('IN');
    });

    it('keeps the zip when the same country is picked again', () => {
        // Given a saved US address
        renderPage(CALIFORNIA);

        // When the country selector reports the country that is already set, as ?country=US does
        changeField(CONST.COUNTRY.US, 'country');

        // Then nothing changes, instead of the country code being written into the zip
        expect(shownAddress()).toEqual({country: CONST.COUNTRY.US, state: 'CA', city: 'Los Angeles', zip: '90001'});
    });

    it('keeps every field an autocomplete suggestion fills in one go', () => {
        // Given a saved address in India
        renderPage(INDIA);

        // When a Google Places suggestion fills country, state, city and zip in one event, the way AddressSearch does
        const {onAddressChanged} = form.mock.calls.at(-1)?.[0] ?? {};
        act(() => {
            onAddressChanged?.(CONST.COUNTRY.US, 'country');
            onAddressChanged?.('CA', 'state');
            onAddressChanged?.('Los Angeles', 'city');
            onAddressChanged?.('90001', 'zipPostCode');
        });

        // Then the form shows the whole suggestion, instead of the last change putting back the old country, state and city
        expect(shownAddress()).toEqual({country: CONST.COUNTRY.US, state: 'CA', city: 'Los Angeles', zip: '90001'});
    });

    it('keeps a ?country= value that matches the default when the saved address loads afterwards', () => {
        // Given the page opened with ?country=US before the saved address loaded, on a device whose default country is the US
        const {rerender} = render(
            <AddressPage
                title="Address"
                isLoadingApp={false}
                defaultCountry={CONST.COUNTRY.US}
                updateAddress={() => {}}
            />,
        );
        // When CountrySelector applies US and then the saved India address arrives
        changeField(CONST.COUNTRY.US, 'country');
        rerender(
            <AddressPage
                title="Address"
                address={INDIA}
                isLoadingApp={false}
                defaultCountry={CONST.COUNTRY.US}
                updateAddress={() => {}}
            />,
        );

        // Then the country from the URL stays, instead of the late saved country replacing it
        expect(shownAddress().country).toBe(CONST.COUNTRY.US);
    });
});
