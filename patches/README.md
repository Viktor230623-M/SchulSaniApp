# Native dependency patch

`react-native-screens@4.19.0.patch` preserves the React Native intrinsic header size when UIKit lays out the shared glass background. Without it, the simulator compresses a 44 point button group to 36 points while the child controls stay 44 points tall, placing their centers four points below the capsule center.

The two compression resistance settings are backported from [upstream change 3548](https://github.com/software-mansion/react-native-screens/pull/3548), released in screens 4.21.0. Screens 4.19.0 retains the `BottomTabs` and `BottomTabsScreen` exports consumed by Expo Router 6.0.24; screens 4.20 and 4.21 remove those exports and the app fails to render its native tabs. This is why upgrading the package alone cannot supply the fix within Expo SDK 54.

pnpm applies the checked patch during installation. Keep the patch, workspace registration and lockfile together. Remove the patch when the Expo and router upgrade supports a screens release containing the upstream fix. Verify native action alignment and tab navigation in the simulator after removal.
