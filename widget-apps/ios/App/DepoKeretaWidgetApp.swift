import SwiftUI
import WidgetKit

@main
struct DepoKeretaWidgetApp: App {
    @StateObject private var model = NativeAppModel()

    var body: some Scene {
        WindowGroup {
            NativeRootView()
                .environmentObject(model)
                .preferredColorScheme(.dark)
                .task { await model.bootstrap() }
        }
    }
}
