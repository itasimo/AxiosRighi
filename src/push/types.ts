export type PushSource = "fcm" | "mcs"
export type NormalizedNotification = {
    id: string
    title: string
    body: string
    data: Record<string, string>
    source: PushSource
    receivedAt: number
    topic?: string
    customerId?: string
    userId?: string
    appActions?: unknown
    raw?: unknown
}
export type NotificationOpenedEvent = NormalizedNotification & {
    openedAt: number
}
export type PushModuleConfig = {
    projectId: string
    appId: string
    apiKey: string
    messagingSenderId: string
    androidPackageName: string
    androidPackageCertSha1: string
    notificationChannelId: string
}
export interface PushModule {
    init(config: PushModuleConfig): Promise<void>
    getToken(): Promise<string>
    deleteToken(): Promise<void>
    subscribeTopic(topic: string): Promise<void>
    unsubscribeTopic(topic: string): Promise<void>
    onTokenRefresh(cb: (token: string) => void): void
    onNotification(cb: (n: NormalizedNotification) => void): void
    onNotificationOpened(cb: (n: NotificationOpenedEvent) => void): void
    stop(): Promise<void>
}
