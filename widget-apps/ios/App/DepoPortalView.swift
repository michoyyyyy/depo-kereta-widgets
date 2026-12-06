import SwiftUI
import WebKit
import UIKit

struct DepoPortalView: View {
    let url: URL
    @State private var isLoading = true
    @State private var loadFailed = false
    @State private var reloadToken = 0

    var body: some View {
        ZStack(alignment: .top) {
            Color(red: 0.027, green: 0.043, blue: 0.078).ignoresSafeArea()
            DepoWebsiteWebView(url: url, reloadToken: reloadToken, isLoading: $isLoading, loadFailed: $loadFailed)
                .background(Color.clear)
            if isLoading {
                ProgressView("Memuat Depo Kereta…")
                    .tint(Color(red: 0.43, green: 0.88, blue: 0.78))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(.ultraThinMaterial, in: Capsule())
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .allowsHitTesting(false)
            }
            if loadFailed {
                VStack(spacing: 12) {
                    Image(systemName: "wifi.exclamationmark")
                        .font(.system(size: 30, weight: .semibold))
                    Text("Portal belum dapat dimuat")
                        .font(.headline)
                    Text("Periksa koneksi internet. Saat website pernah dibuka, sebagian halaman mungkin masih tersedia dari cache WebKit.")
                        .font(.subheadline)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.white.opacity(0.72))
                    Button("Coba Lagi") { loadFailed = false; isLoading = true; reloadToken += 1 }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(red: 0.12, green: 0.55, blue: 0.52))
                }
                .padding(28)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(red: 0.027, green: 0.043, blue: 0.078))
            }
        }
        .ignoresSafeArea(edges: .top)
    }
}

private struct DepoWebsiteWebView: UIViewRepresentable {
    let url: URL
    let reloadToken: Int
    @Binding var isLoading: Bool
    @Binding var loadFailed: Bool

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.027, green: 0.043, blue: 0.078, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
        context.coordinator.lastLoadedURL = url.absoluteString
        context.coordinator.lastReloadToken = reloadToken
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        let urlChanged = context.coordinator.lastLoadedURL != url.absoluteString
        let retryRequested = context.coordinator.lastReloadToken != reloadToken
        if urlChanged || retryRequested {
            isLoading = true
            context.coordinator.lastLoadedURL = url.absoluteString
            context.coordinator.lastReloadToken = reloadToken
            webView.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let parent: DepoWebsiteWebView
        private let allowedHost = "depo-kereta.vercel.app"
        var lastLoadedURL = ""
        var lastReloadToken = -1

        init(_ parent: DepoWebsiteWebView) { self.parent = parent }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            parent.isLoading = true
            parent.loadFailed = false
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            parent.isLoading = false
            parent.loadFailed = false
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
            parent.loadFailed = true
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
            parent.loadFailed = true
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let target = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            let scheme = target.scheme?.lowercased() ?? ""
            let host = target.host?.lowercased() ?? ""
            if scheme == "https" && host == allowedHost {
                decisionHandler(.allow)
                return
            }
            if ["about", "data", "blob", "javascript"].contains(scheme) {
                decisionHandler(.allow)
                return
            }
            if ["mailto", "tel", "sms"].contains(scheme) || scheme == "https" || scheme == "http" {
                UIApplication.shared.open(target)
            }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            guard navigationAction.targetFrame == nil, let target = navigationAction.request.url else { return nil }
            if target.host?.lowercased() == allowedHost {
                webView.load(navigationAction.request)
            } else {
                UIApplication.shared.open(target)
            }
            return nil
        }
    }
}
