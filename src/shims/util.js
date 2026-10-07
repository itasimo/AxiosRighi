export const types = {
    isAnyArrayBuffer: () => false,
    isArrayBufferView: () => false,
    isDate: () => false,
    isNativeError: () => false,
    isRegExp: () => false
};
export const deprecate = (fn: any) => fn;
export const promisify = (fn: any) => fn;
export default { types, deprecate, promisify };
