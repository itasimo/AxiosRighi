export const basename = (p: string) => (p ? p.split(/[\\/]/).pop() || '' : '');
export const join = (...args: string[]) => args.filter(Boolean).join('/');
export const resolve = (...args: string[]) => args.join('/');
export default { basename, join, resolve };
