// ============================================================================
// iOS WidgetKit SwiftUI Template & Bridge (`AxiosWidget.swift`)
// Reads shared JSON payload from iOS App Group: group.com.axios.client
// ============================================================================

import WidgetKit
import SwiftUI

struct AxiosWidgetEntry: TimelineEntry {
    let date: Date
    let homeworkCount: Int
    let nextTestSubject: String
    let nextTestDate: String
    let gradeAverage: String
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> AxiosWidgetEntry {
        AxiosWidgetEntry(date: Date(), homeworkCount: 3, nextTestSubject: "Matematica", nextTestDate: "Domani", gradeAverage: "8.2")
    }

    func getSnapshot(in context: Context, completion: @escaping (AxiosWidgetEntry) -> ()) {
        let entry = loadEntry()
        completion(entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AxiosWidgetEntry>) -> ()) {
        let entry = loadEntry()
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: Date())!
        let timeline = Timeline(entries: [entry], policy: .after(nextUpdate))
        completion(timeline)
    }

    private func loadEntry() -> AxiosWidgetEntry {
        guard let sharedDefaults = UserDefaults(suiteName: "group.com.axios.client"),
              let jsonString = sharedDefaults.string(forKey: "axios_widget_payload"),
              let data = jsonString.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any] else {
            return AxiosWidgetEntry(date: Date(), homeworkCount: 0, nextTestSubject: "Nessuna", nextTestDate: "-", gradeAverage: "N/D")
        }

        let hwCount = json["todayHomeworkCount"] as? Int ?? 0
        let test = json["nextTest"] as? [String: Any]
        let testSubj = test?["subject"] as? String ?? "Nessuna"
        let testDate = test?["date"] as? String ?? "-"
        let avg = json["gradeAverage"] as? String ?? "N/D"

        return AxiosWidgetEntry(date: Date(), homeworkCount: hwCount, nextTestSubject: testSubj, nextTestDate: testDate, gradeAverage: avg)
    }
}

struct AxiosWidgetEntryView : View {
    var entry: Provider.Entry

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("AXIOS Righi")
                    .font(.system(size: 10, weight: .black))
                    .foregroundColor(.blue)
                Spacer()
                Text(entry.gradeAverage)
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(.green)
            }

            Divider()

            HStack {
                VStack(alignment: .leading) {
                    Text("Compiti aperti")
                        .font(.system(size: 9))
                        .foregroundColor(.gray)
                    Text("\\(entry.homeworkCount)")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundColor(.white)
                }
                Spacer()
                VStack(alignment: .trailing) {
                    Text("Prossima Verifica")
                        .font(.system(size: 9))
                        .foregroundColor(.gray)
                    Text("\\(entry.nextTestSubject)")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(.orange)
                }
            }
        }
        .padding(12)
        .background(Color(red: 0.11, green: 0.16, blue: 0.23))
    }
}

@main
struct AxiosWidgets: Widget {
    let kind: String = "AxiosWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            AxiosWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Registro Axios")
        .description("Visualizza compiti e verifiche in primo piano.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
