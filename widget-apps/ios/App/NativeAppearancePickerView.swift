import SwiftUI
import UIKit

struct NativeBackgroundPreset: Identifiable, Hashable {
    let id: String
    let title: String
    let start: String
    let end: String

    static let all: [NativeBackgroundPreset] = [
        .init(id: "obsidian", title: "Obsidian", start: "#080808", end: "#202020"),
        .init(id: "midnight", title: "Midnight", start: "#101827", end: "#2D4566"),
        .init(id: "deepNavy", title: "Deep Navy", start: "#101A3B", end: "#293F78"),
        .init(id: "ocean", title: "Ocean", start: "#082B3B", end: "#176B84"),
        .init(id: "blueCurrent", title: "Blue Current", start: "#0B2937", end: "#237D8B"),
        .init(id: "teal", title: "Teal", start: "#0B302B", end: "#1C6A61"),
        .init(id: "jade", title: "Jade", start: "#102B32", end: "#286B65"),
        .init(id: "forest", title: "Forest", start: "#10291F", end: "#3B6040"),
        .init(id: "olive", title: "Olive", start: "#252D1B", end: "#66663C"),
        .init(id: "indigo", title: "Indigo", start: "#171C43", end: "#45417D"),
        .init(id: "cobalt", title: "Cobalt", start: "#10294B", end: "#2A5FA0"),
        .init(id: "violet", title: "Violet", start: "#281B42", end: "#624582"),
        .init(id: "plum", title: "Plum", start: "#32192F", end: "#7C426B"),
        .init(id: "rose", title: "Rose", start: "#351E30", end: "#8D4964"),
        .init(id: "burgundy", title: "Burgundy", start: "#2C1724", end: "#713449"),
        .init(id: "ember", title: "Ember", start: "#3A1D17", end: "#A05231"),
        .init(id: "terracotta", title: "Terracotta", start: "#3C241B", end: "#8F5B3E"),
        .init(id: "amber", title: "Amber", start: "#392813", end: "#89622D"),
        .init(id: "cocoa", title: "Cocoa", start: "#302018", end: "#76533C"),
        .init(id: "graphite", title: "Graphite", start: "#171F2B", end: "#4D5A6B"),
        .init(id: "steel", title: "Steel", start: "#172A3A", end: "#456780"),
        .init(id: "arctic", title: "Arctic", start: "#153147", end: "#477B95"),
        .init(id: "aurora", title: "Aurora", start: "#102B36", end: "#37656B"),
        .init(id: "sakura", title: "Sakura", start: "#382033", end: "#805878")
    ]
}

struct NativeAppearancePickerView: View {
    @EnvironmentObject private var model: NativeAppModel
    @Environment(\.dismiss) private var dismiss
    @State private var startColor = Color(hexString: "#080808")
    @State private var endColor = Color(hexString: "#202020")
    @State private var showCustom = false

    private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

    var body: some View {
        NavigationStack {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Pengaturan tampilan")
                            .font(.system(size: 23, weight: .bold, design: .rounded))
                        Text("Pilih background aplikasi. Material Liquid Glass tetap netral dan transparan.")
                            .font(.system(size: 12)).foregroundStyle(.white.opacity(0.65))
                    }

                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .fill(LinearGradient(colors: [startColor, endColor], startPoint: .topLeading, endPoint: .bottomTrailing))
                        .overlay(alignment: .bottomLeading) {
                            Text("PREVIEW DEPO KERETA")
                                .font(.system(size: 10, weight: .heavy, design: .monospaced))
                                .tracking(1.2).foregroundStyle(.white.opacity(0.78)).padding(15)
                        }
                        .overlay(RoundedRectangle(cornerRadius: 22).stroke(.white.opacity(0.18), lineWidth: 1))
                        .frame(height: 112)

                    Text("PRESET BACKGROUND").font(.system(size: 10, weight: .heavy, design: .monospaced)).tracking(1.2).foregroundStyle(.white.opacity(0.60))
                    LazyVGrid(columns: columns, spacing: 10) {
                        ForEach(NativeBackgroundPreset.all) { preset in
                            Button {
                                startColor = Color(hexString: preset.start)
                                endColor = Color(hexString: preset.end)
                                model.applyBackground(startHex: preset.start, endHex: preset.end)
                            } label: {
                                HStack(spacing: 10) {
                                    RoundedRectangle(cornerRadius: 8)
                                        .fill(LinearGradient(colors: [Color(hexString: preset.start), Color(hexString: preset.end)], startPoint: .topLeading, endPoint: .bottomTrailing))
                                        .frame(width: 42, height: 35)
                                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(.white.opacity(0.28), lineWidth: 0.8))
                                    Text(preset.title).font(.system(size: 11, weight: .semibold)).foregroundStyle(.white)
                                    Spacer(minLength: 0)
                                    if model.backgroundStartHex.caseInsensitiveCompare(preset.start) == .orderedSame && model.backgroundEndHex.caseInsensitiveCompare(preset.end) == .orderedSame {
                                        Image(systemName: "checkmark.circle.fill").font(.system(size: 13)).foregroundStyle(.white)
                                    }
                                }
                                .padding(9)
                                .background(.white.opacity(0.065), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 13).stroke(.white.opacity(0.14), lineWidth: 0.8))
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    Button {
                        Task { await model.useGlobalBackground() }
                    } label: {
                        HStack { Image(systemName: "globe"); Text("Gunakan tema global Direktur"); Spacer(); Image(systemName: "arrow.down.circle") }
                            .font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
                            .padding(12).background(.ultraThinMaterial, in: Capsule())
                            .overlay(Capsule().stroke(.white.opacity(0.22), lineWidth: 0.8))
                    }.buttonStyle(.plain)

                    DisclosureGroup("Warna custom", isExpanded: $showCustom) {
                        VStack(alignment: .leading, spacing: 13) {
                            ColorPicker("Warna awal", selection: $startColor, supportsOpacity: false)
                            ColorPicker("Warna akhir", selection: $endColor, supportsOpacity: false)
                            Button {
                                model.applyBackground(startHex: startColor.hexRGB, endHex: endColor.hexRGB)
                            } label: {
                                Text("Terapkan warna custom").font(.system(size: 12, weight: .bold)).frame(maxWidth: .infinity).padding(12)
                                    .background(.white.opacity(0.14), in: Capsule())
                                    .overlay(Capsule().stroke(.white.opacity(0.28), lineWidth: 0.8))
                            }.buttonStyle(.plain)
                        }
                        .padding(.top, 12)
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .tint(.white)
                    .padding(14)
                    .background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(.white.opacity(0.14), lineWidth: 0.8))

                    Text("Pengaturan disimpan di perangkat ini dan dibagikan ke widget melalui App Group apabila tersedia.")
                        .font(.system(size: 10)).foregroundStyle(.white.opacity(0.52))
                }
                .padding(18)
            }
            .background(Color.black.ignoresSafeArea())
            .navigationTitle("Tampilan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Selesai") { dismiss() }.foregroundStyle(.white)
                }
            }
            .onAppear {
                startColor = Color(hexString: model.backgroundStartHex)
                endColor = Color(hexString: model.backgroundEndHex)
            }
        }
        .preferredColorScheme(.dark)
    }
}

extension Color {
    init(hexString: String) {
        let cleaned = hexString.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        let value = UInt64(cleaned, radix: 16) ?? 0x080808
        self.init(.sRGB,
                  red: Double((value >> 16) & 0xFF) / 255,
                  green: Double((value >> 8) & 0xFF) / 255,
                  blue: Double(value & 0xFF) / 255,
                  opacity: 1)
    }

    var hexRGB: String {
        let uiColor = UIColor(self)
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 1
        uiColor.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        return String(format: "#%02X%02X%02X", Int(red * 255), Int(green * 255), Int(blue * 255))
    }
}
