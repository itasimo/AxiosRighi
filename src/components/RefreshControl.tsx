// Drop-in replacement of React Native's RefreshControl: tells the data cache
// that the user explicitly asked for fresh data, so the reload skips the
// "still recent" shortcut used on the web (see DataCache.userRefresh).
import React from "react"
import {
    RefreshControl as RNRefreshControl,
    type RefreshControlProps,
} from "react-native"
import { DataCache } from "../services/cache"

export const RefreshControl: React.FC<RefreshControlProps> = ({
    onRefresh,
    ...props
}) => (
    <RNRefreshControl
        {...props}
        onRefresh={
            onRefresh
                ? () => {
                      DataCache.userRefresh()
                      onRefresh()
                  }
                : undefined
        }
    />
)
