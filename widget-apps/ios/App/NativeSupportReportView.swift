import SwiftUI

/// Public native help/incident/feedback form. Submissions are validated server-side.
struct NativeSupportReportView: View {
    let stations: [StationDTO]
    @Environment(\.dismiss) private var dismiss
    @State private var category = "incident"
    @State private var stationID = ""
    @State private var title = ""
    @State private var description = ""
    @State private var contact = ""
    @State private var busy = false
    @State private var resultMessage = "Jangan sertakan password, token, atau data rahasia."
    @State private var submitted = false

    private let categories: [(String, String)] = [
        ("incident", "Laporan insiden"),
        ("feedback", "Masukan / saran"),
        ("maintenance", "Perawatan / maintenance"),
        ("other", "Lainnya")
    ]

    var body: some View {
        NavigationStack {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Pusat Bantuan").font(.system(size: 27, weight: .bold, design: .rounded))
                        Text("Laporkan kendala operasional atau kirim saran pengembangan Depo Kereta.")
                            .font(.system(size: 12)).foregroundStyle(.white.opacity(0.65))
                    }
                    VStack(alignment: .leading, spacing: 11) {
                        Picker("Jenis laporan", selection: $category) {
                            ForEach(categories, id: \.0) { Text($0.1).tag($0.0) }
                        }.tint(.white)
                        Picker("Stasiun terkait (opsional)", selection: $stationID) {
                            Text("Tidak terkait stasiun").tag("")
                            ForEach(stations) { station in Text("\(station.name) · \(station.code)").tag(station.id) }
                        }.tint(.white)
                        field("Judul laporan (5–120 karakter)", text: $title)
                        VStack(alignment: .leading, spacing: 5) {
                            Text("DESKRIPSI · 15–3.000 KARAKTER").font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.56))
                            TextEditor(text: $description).scrollContentBackground(.hidden).padding(8).frame(minHeight: 150)
                                .background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(.white.opacity(0.18), lineWidth: 1))
                        }
                        field("Kontak opsional (email / WhatsApp)", text: $contact)
                        Text("Laporan dapat ditinjau Admin dan Direktur. Hindari memasukkan informasi sensitif.")
                            .font(.system(size: 9)).foregroundStyle(.white.opacity(0.58))
                        Button { Task { await submit() } } label: {
                            HStack { if busy { ProgressView().tint(.white) }; Text(submitted ? "Kirim laporan lain" : "Kirim laporan"); Spacer(); Image(systemName: "paperplane.fill") }
                                .font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
                                .padding(14).background(.black.opacity(0.18), in: Capsule())
                                .overlay(Capsule().stroke(.white.opacity(0.28), lineWidth: 1))
                        }.buttonStyle(.plain).disabled(busy || title.trimmingCharacters(in: .whitespacesAndNewlines).count < 5 || description.trimmingCharacters(in: .whitespacesAndNewlines).count < 15)
                        Text(resultMessage).font(.system(size: 10)).foregroundStyle(.white.opacity(0.68)).textSelection(.enabled)
                    }
                    .padding(15).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(.white.opacity(0.22), lineWidth: 1))
                }
                .padding(18)
            }
            .background(Color.black.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Tutup") { dismiss() }.foregroundStyle(.white) } }
        }
        .preferredColorScheme(.dark)
    }

    private func field(_ label: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.56))
            TextField(label, text: text).textInputAutocapitalization(.sentences).nativeSupportFieldStyle()
        }
    }

    @MainActor private func submit() async {
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanDescription = description.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (5...120).contains(cleanTitle.count), (15...3000).contains(cleanDescription.count) else {
            resultMessage = "Judul atau deskripsi belum memenuhi batas karakter."; return
        }
        busy = true; defer { busy = false }
        do {
            let response = try await NativeManagementAPI.publicAction("submitSupportReport", payload: [
                "category": category,
                "title": cleanTitle,
                "description": cleanDescription,
                "stationId": stationID,
                "contact": contact.trimmingCharacters(in: .whitespacesAndNewlines),
                "website": ""
            ])
            let reportID = response["id"] as? String ?? "diterima"
            resultMessage = (response["message"] as? String ?? "Laporan berhasil diterima.") + " ID: \(reportID)"
            submitted = true
            title = ""; description = ""; contact = ""
        } catch { resultMessage = "Gagal mengirim laporan: \(error.localizedDescription)" }
    }
}

private extension View {
    func nativeSupportFieldStyle() -> some View {
        self.padding(12).background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(.white.opacity(0.18), lineWidth: 1))
    }
}
