import type {SharedValue} from 'react-native-reanimated';

import {useState} from 'react';
import {useAnimatedReaction} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';

/** How far a floating header has slid from where it rests, mirrored to JS so only the boundary and its tooltips re-render while it slides */
function useHeaderShift(topInsetShift: SharedValue<number> | undefined) {
    // Starts from where the header is now, since it may already have slid away when the chart mounts
    const [shift, setShift] = useState(() => topInsetShift?.get() ?? 0);

    useAnimatedReaction(
        () => topInsetShift?.get() ?? 0,
        (current, previous) => {
            if (current === previous) {
                return;
            }
            scheduleOnRN(setShift, current);
        },
    );

    return shift;
}

export default useHeaderShift;
