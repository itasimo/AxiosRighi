import React, { useEffect, useState } from "react"

const FIRST = 10
const STEP = 20

/**
 * Elenchi lunghi: subito quello che si vede, il resto un attimo dopo, cosi'
 * la pagina si apre al tocco. I figli gia' mostrati non si ridisegnano.
 */
export const Gradual: React.FC<{ children: React.ReactNode[] }> = ({
    children,
}) => {
    const [shown, setShown] = useState(FIRST)
    const missing = children.length > shown
    useEffect(() => {
        if (!missing) return
        const timer = setTimeout(
            () => setShown((n) => n + STEP),
            shown === FIRST ? 200 : 40,
        )
        return () => clearTimeout(timer)
    }, [missing, shown])
    return <>{missing ? children.slice(0, shown) : children}</>
}
