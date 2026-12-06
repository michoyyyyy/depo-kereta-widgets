import SwiftUI

/// Shared monochrome glass surfaces for the native iOS experience.
/// iOS 26 uses the system Liquid Glass renderer; iOS 17–25 keep a material fallback.
extension View {
    @ViewBuilder
    func depoGlassSurface<S: Shape>(in shape: S) -> some View {
#if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self
                .glassEffect(.regular, in: shape)
                .overlay(shape.stroke(.white.opacity(0.22), lineWidth: 0.8))
                .shadow(color: .black.opacity(0.16), radius: 18, y: 8)
        } else {
            self
                .background(.ultraThinMaterial, in: shape)
                .background(.black.opacity(0.10), in: shape)
                .overlay(shape.stroke(.white.opacity(0.20), lineWidth: 0.9))
                .shadow(color: .black.opacity(0.16), radius: 16, y: 7)
        }
#else
        self
            .background(.ultraThinMaterial, in: shape)
            .background(.black.opacity(0.10), in: shape)
            .overlay(shape.stroke(.white.opacity(0.20), lineWidth: 0.9))
            .shadow(color: .black.opacity(0.16), radius: 16, y: 7)
#endif
    }

    @ViewBuilder
    func depoInteractiveGlassSurface<S: Shape>(in shape: S) -> some View {
#if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self
                .glassEffect(.regular.interactive(), in: shape)
                .overlay(shape.stroke(.white.opacity(0.25), lineWidth: 0.9))
                .shadow(color: .black.opacity(0.13), radius: 12, y: 5)
        } else {
            self
                .background(.ultraThinMaterial, in: shape)
                .background(.black.opacity(0.12), in: shape)
                .overlay(shape.stroke(.white.opacity(0.23), lineWidth: 0.9))
                .shadow(color: .black.opacity(0.13), radius: 12, y: 5)
        }
#else
        self
            .background(.ultraThinMaterial, in: shape)
            .background(.black.opacity(0.12), in: shape)
            .overlay(shape.stroke(.white.opacity(0.23), lineWidth: 0.9))
            .shadow(color: .black.opacity(0.13), radius: 12, y: 5)
#endif
    }
}
