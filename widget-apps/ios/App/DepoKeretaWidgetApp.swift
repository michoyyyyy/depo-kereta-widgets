import SwiftUI

@main
struct DepoKeretaWidgetApp: App {
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 14) {
                Text("Depo Kereta Widget")
                    .font(.largeTitle.bold())
                Text("Tambahkan widget Square atau Rectangle dari galeri widget iPhone. Tekan lama widget untuk memilih stasiun dan jenis perjalanan.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
                Text("Data jadwal diambil dari API publik Depo Kereta. Aplikasi ini tidak meminta akses akun atau password.")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }
            .padding(28)
        }
    }
}
