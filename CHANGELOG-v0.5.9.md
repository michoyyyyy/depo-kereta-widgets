# v0.5.9 — Android smoky Liquid Glass navigation

- Restyled Android bottom navigation to match the supplied dark translucent pill reference: live background blur, smoky charcoal surface, subtle light rim, and a darker active capsule.
- Kept the four application destinations: Dashboard, Stasiun, Admin, and Direktur.
- Increased the floating bar height and icon/label sizing for a more balanced pill layout.
- Kept finger-following drag, elastic horizontal stretch, and spring settling when a tab is released.
- Increased blur visibility while keeping the glass tint monochrome; background presets continue to affect the app background, not the glass tint.
- iOS native Liquid Glass implementation is unchanged; both app and widget build metadata are advanced to 0.5.9/build 21.
- Revalidated website/API tests and native source contracts. Android Gradle and Xcode builds still need confirmation through GitHub Actions.
