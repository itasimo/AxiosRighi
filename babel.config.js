// React Compiler solo dove c'e' "use memo": li' React ridisegna e ricalcola
// soltanto le parti con dati cambiati.
module.exports = (api) => {
    api.cache(true)
    const preset = require.resolve("babel-preset-expo", {
        paths: [require.resolve("expo/package.json")],
    })
    return {
        presets: [
            [preset, { reactCompiler: { compilationMode: "annotation" } }],
        ],
    }
}
