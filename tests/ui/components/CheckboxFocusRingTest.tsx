import {render, screen} from '@testing-library/react-native';

import Checkbox from '@components/Checkbox';
import Text from '@components/Text';

import CONST from '@src/CONST';

import React from 'react';

describe('Checkbox focus ring', () => {
    it('paints the keyboard focus ring above its own indicator', () => {
        // Given a checkbox whose indicator fills the whole pressable, like Search's Select all, which removes the indicator's margin
        render(
            <Checkbox
                accessibilityLabel="Select all items"
                isChecked={false}
                onPress={jest.fn()}
                containerStyle={{margin: 0}}
                sentryLabel="Test-Checkbox"
            />,
        );

        // Then the pressable is marked so the web focus ring is drawn on a layer above the opaque indicator instead of underneath it
        const checkbox = screen.getByRole('checkbox', {name: 'Select all items'});
        expect(checkbox.props.dataSet).toEqual(expect.objectContaining({[CONST.INNER_BOX_SHADOW_ELEMENT]: true}));
    });

    it('leaves custom content unmarked, so the overflow the ring layer needs cannot clip it', () => {
        // Given a checkbox that renders its own content instead of the default indicator
        render(
            <Checkbox
                accessibilityLabel="Custom checkbox"
                isChecked={false}
                onPress={jest.fn()}
                sentryLabel="Test-Checkbox"
            >
                <Text>Custom</Text>
            </Checkbox>,
        );

        // Then the pressable keeps the default focus ring
        const checkbox = screen.getByRole('checkbox', {name: 'Custom checkbox'});
        expect(checkbox.props.dataSet).not.toEqual(expect.objectContaining({[CONST.INNER_BOX_SHADOW_ELEMENT]: true}));
    });
});
