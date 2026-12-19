// Worker of the PWA (https://axios-righi.ita-simo013.workers.dev).
//
// Static files are served by the assets layer without running this script
// (free and unlimited). Only the paths in wrangler.web.toml
// `run_worker_first` reach this code:
//   /proxy          same-origin proxy to Axios / school site / tabellone.
//                   Being same-origin the browser sends no CORS preflight,
//                   halving the requests compared to the cross-origin one.
//   /api/tabellone  tabellone fetched by the worker and shared by every
//                   user for a couple of minutes (1 request instead of 4).
import { handleTabellone, proxyUpstream } from "./proxyCore.js"

// Only the PWA itself may use the proxy (it must not become an open proxy).
function fromThisSite(request, url) {
    const site = request.headers.get("Sec-Fetch-Site")
    if (site) return site === "same-origin"
    const origin = request.headers.get("Origin")
    if (origin) return origin === url.origin
    const referer = request.headers.get("Referer") || ""
    return referer.startsWith(url.origin + "/")
}

const forbidden = () =>
    new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403,
        headers: { "content-type": "application/json; charset=utf-8" },
    })

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
        if (url.pathname === "/proxy") {
            if (!fromThisSite(request, url)) return forbidden()
            return proxyUpstream(request, url, {})
        }
        if (url.pathname === "/api/tabellone") {
            if (!fromThisSite(request, url)) return forbidden()
            return handleTabellone({})
        }
        return env.ASSETS.fetch(request)
    },
}
